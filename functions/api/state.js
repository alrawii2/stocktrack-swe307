/* Shared StockTrack data for the store and the admin (Cloudflare Pages Function + D1).
   GET  /api/state -> { rev, data } or null when nothing is stored yet
   PUT  /api/state -> stores the shared records, returns { rev }
   One row holds the whole demo state; last write wins. */
const SHARED = ['users', 'products', 'suppliers', 'orders', 'sales', 'purchases'];
const MAX_BYTES = 1_000_000;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function ensureTable(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL)').run();
}

export async function onRequestGet({ env }) {
  await ensureTable(env.DB);
  const row = await env.DB.prepare('SELECT rev, data FROM state WHERE id = 1').first();
  return json(row ? { rev: row.rev, data: JSON.parse(row.data) } : null);
}

export async function onRequestPut({ request, env }) {
  const text = await request.text();
  if (text.length > MAX_BYTES) return json({ error: 'too large' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: 'invalid json' }, 400); }
  if (!body || typeof body !== 'object' || !SHARED.every(k => Array.isArray(body[k]))) return json({ error: 'invalid shape' }, 400);
  // Never accept plain-text passwords into the shared copy.
  body.users = body.users.map(({ password, ...u }) => u);
  const data = JSON.stringify(Object.fromEntries(SHARED.map(k => [k, body[k]])));
  const rev = Date.now();
  await ensureTable(env.DB);
  await env.DB.prepare('INSERT INTO state (id, rev, data) VALUES (1, ?1, ?2) ON CONFLICT(id) DO UPDATE SET rev = ?1, data = ?2').bind(rev, data).run();
  return json({ rev });
}
