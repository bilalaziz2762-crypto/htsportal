import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import pg from "pg";

const { Pool } = pg;
const root = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3000);
const secret = process.env.ADMIN_SESSION_SECRET || "development-only-change-me";
const adminUser = "admin";
const adminPasswordHash = "2c1b3d362173c49d09ffe1e6fb3ff5edf63bbd515c414f03ceb61a10f267a620";
const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false },
  max: 5
}) : null;

app.disable("x-powered-by");
app.use(express.json({ limit: "8mb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const sessions = new Map();
const cookie = (req) => (req.headers.cookie || "").match(/hse_admin=([^;]+)/)?.[1];
const isAdmin = (req) => {
  const token = cookie(req);
  const value = token && sessions.get(token);
  return value && value > Date.now();
};
const validHash = (password) => crypto.createHash("sha256").update(password).digest("hex") === adminPasswordHash;
const setCookie = (res, token, maxAge) => res.setHeader("Set-Cookie", `hse_admin=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);

async function dbReady() {
  if (!pool) throw new Error("DATABASE_URL is not configured");
  await pool.query(`CREATE TABLE IF NOT EXISTS hse_portal_records (
    id integer PRIMARY KEY DEFAULT 1,
    records jsonb NOT NULL DEFAULT '[]'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query("INSERT INTO hse_portal_records (id) VALUES (1) ON CONFLICT (id) DO NOTHING");
  await pool.query(`CREATE TABLE IF NOT EXISTS hse_portal_content (
    id integer PRIMARY KEY DEFAULT 1,
    posts jsonb NOT NULL DEFAULT '[]'::jsonb,
    media jsonb NOT NULL DEFAULT '[]'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query("INSERT INTO hse_portal_content (id) VALUES (1) ON CONFLICT (id) DO NOTHING");
}
const requireDb = async (res) => {
  if (!pool) { res.status(503).json({ error: "Persistent database is not configured" }); return false; }
  return true;
};
const requireAdmin = (req, res) => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Authentication required" }); return false; }
  return true;
};

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body || {};
  if (username !== adminUser || typeof password !== "string" || !validHash(password)) return res.status(401).json({ error: "Invalid credentials" });
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, Date.now() + 30 * 60 * 1000);
  setCookie(res, token, 1800);
  res.json({ ok: true });
});
app.post("/api/auth/logout", (req, res) => {
  const token = cookie(req); if (token) sessions.delete(token);
  setCookie(res, "", 0); res.json({ ok: true });
});
app.get("/api/records", async (req, res) => {
  if (!requireAdmin(req, res) || !(await requireDb(res))) return;
  try { const result = await pool.query("SELECT records FROM hse_portal_records WHERE id=1"); res.json({ records: result.rows[0]?.records || [] }); }
  catch (error) { console.error(error); res.status(500).json({ error: "Unable to read records" }); }
});
app.put("/api/records/bulk", async (req, res) => {
  if (!requireAdmin(req, res) || !(await requireDb(res))) return;
  const records = req.body?.records;
  if (!Array.isArray(records) || records.length > 5000) return res.status(400).json({ error: "records must be an array of at most 5000 items" });
  try {
    await pool.query("UPDATE hse_portal_records SET records=$1::jsonb, updated_at=now() WHERE id=1", [JSON.stringify(records)]);
    res.json({ ok: true, count: records.length });
  } catch (error) { console.error(error); res.status(500).json({ error: "Unable to save records" }); }
});
app.get("/api/content", async (req, res) => {
  if (!(await requireDb(res))) return;
  try { const result = await pool.query("SELECT posts, media FROM hse_portal_content WHERE id=1"); res.json(result.rows[0] || { posts: [], media: [] }); }
  catch (error) { console.error(error); res.status(500).json({ error: "Unable to read published content" }); }
});
app.put("/api/content/bulk", async (req, res) => {
  if (!requireAdmin(req, res) || !(await requireDb(res))) return;
  const posts = req.body?.posts, media = req.body?.media;
  if (!Array.isArray(posts) || !Array.isArray(media) || posts.length > 100 || media.length > 60) return res.status(400).json({ error: "Invalid content payload" });
  try {
    await pool.query("UPDATE hse_portal_content SET posts=$1::jsonb, media=$2::jsonb, updated_at=now() WHERE id=1", [JSON.stringify(posts), JSON.stringify(media)]);
    res.json({ ok: true, posts: posts.length, media: media.length });
  } catch (error) { console.error(error); res.status(500).json({ error: "Unable to save published content" }); }
});

app.use(express.static(root, { extensions: ["html"] }));
app.get("*splat", (req, res) => res.sendFile(path.join(root, "index.html")));

export default app;
if (!process.env.VERCEL) {
  if (pool) dbReady().then(() => app.listen(port, () => console.log(`HSE portal listening on ${port}`))).catch((error) => { console.error("Database initialization failed:", error.message); process.exit(1); });
  else app.listen(port, () => console.warn(`HSE portal listening on ${port}; DATABASE_URL is not configured`));
} else if (pool) {
  dbReady().catch((error) => console.error("Database initialization failed:", error.message));
}