// Sign-in and private draft storage for the Writer Portal.
const ORIGINS = ['https://mlbwriterportal.cloud', 'https://www.mlbwriterportal.cloud', 'https://ajg1915.github.io'];
const DAYS = 30, MAX = 5_000_000, FIELDS = ['title', 'body', 'notes', 'tags', 'cats', 'summary', 'google', 'status'];
const enc = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = s => crypto.subtle.digest('SHA-256', enc.encode(s));
// Compares fixed-length hashes in full, so timing gives nothing away.
async function same(a, b) {
  const [x, y] = (await Promise.all([sha(a), sha(b)])).map(v => new Uint8Array(v));
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
// The password is part of the signing key, so changing it signs every device out.
async function sign(env, text) {
  let seed = await env.DRAFTS.get('session-seed');
  if (!seed) { seed = b64(crypto.getRandomValues(new Uint8Array(32))); await env.DRAFTS.put('session-seed', seed); }
  const key = await crypto.subtle.importKey('raw', enc.encode(seed + '|' + env.LOGIN_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
async function signedIn(req, env) {
  const [exp, sig] = (req.headers.get('authorization') || '').replace(/^Bearer /, '').split('.');
  return !!sig && /^\d+$/.test(exp) && +exp > Date.now() && same(sig, await sign(env, exp));
}
const clean = d => {
  if (!d || typeof d.id !== 'string' || !/^[a-z0-9]{1,40}$/.test(d.id) || !Number.isFinite(d.updated)) return null;
  if (d.deleted) return { id: d.id, updated: d.updated, deleted: true };
  return { id: d.id, updated: d.updated, ...Object.fromEntries(FIELDS.map(k => [k, String(d[k] ?? '')])) };
};

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin'), ok = ORIGINS.includes(origin), path = new URL(req.url).pathname;
    const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin', ...(ok && { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT', 'access-control-max-age': '86400' }) };
    const send = (status, body) => Response.json(body, { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (origin && !ok) return send(403, { error: 'origin' });
    if (!env.LOGIN_EMAIL || !env.LOGIN_PASSWORD) return send(503, { error: 'setup' });
    try {
      if (path === '/login' && req.method === 'POST') {
        const { success } = await env.LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || 'none' });
        if (!success) return send(429, { error: 'slow' });
        const b = await req.json().catch(() => ({}));
        const [e, p] = await Promise.all([same(String(b.email || '').trim().toLowerCase(), env.LOGIN_EMAIL.trim().toLowerCase()), same(String(b.password || ''), env.LOGIN_PASSWORD)]);
        if (!(e && p)) return send(401, { error: 'wrong' });
        const exp = String(Date.now() + DAYS * 864e5);
        return send(200, { token: exp + '.' + await sign(env, exp) });
      }
      if (path === '/drafts' && req.method === 'PUT') {
        if (!await signedIn(req, env)) return send(401, { error: 'signin' });
        const text = await req.text(); if (text.length > MAX) return send(413, { error: 'big' });
        let list; try { list = JSON.parse(text); } catch { return send(400, { error: 'json' }); }
        if (!Array.isArray(list)) return send(400, { error: 'json' });
        const old = await env.DRAFTS.get('drafts', 'json') || [], all = new Map(old.map(d => [d.id, d]));
        let changed = false;
        for (const d of list.map(clean)) if (d && !(all.get(d.id)?.updated >= d.updated)) { all.set(d.id, d); changed = true; }
        const out = [...all.values()];
        if (changed) await env.DRAFTS.put('drafts', JSON.stringify(out));
        return send(200, out);
      }
      return send(404, { error: 'none' });
    } catch (err) { console.error(err); return send(500, { error: 'server' }); }
  }
};
