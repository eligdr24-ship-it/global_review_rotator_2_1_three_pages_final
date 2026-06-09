const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'change-me-now';
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const SEED_PATH = path.join(DATA_DIR, 'seed.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

function dayKey(date = new Date()) { return date.toISOString().slice(0, 10); }
function dateOnly(ts) { return String(ts || '').slice(0, 10); }
function recentDays(count = 3) {
  const out = [];
  const d = new Date();
  for (let i = 0; i < count; i++) {
    const x = new Date(d);
    x.setUTCDate(d.getUTCDate() - i);
    out.push(dayKey(x));
  }
  return out;
}
function loadSeed() {
  try { return JSON.parse(fs.readFileSync(SEED_PATH, 'utf8')); }
  catch { return { links: [], texts: [] }; }
}
function cleanState(state = {}) {
  return {
    doneLinks: Array.isArray(state.doneLinks) ? state.doneLinks : [],
    usedTexts: Array.isArray(state.usedTexts) ? state.usedTexts : [],
    linkPtr: Number.isInteger(state.linkPtr) ? state.linkPtr : 0,
    textPtr: Number.isInteger(state.textPtr) ? state.textPtr : 0,
    history: Array.isArray(state.history) ? state.history : []
  };
}
function defaultDb() {
  const seed = loadSeed();
  return { data: seed, state: cleanState(), updatedAt: new Date().toISOString() };
}
function ensureDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) saveDb(defaultDb());
}
function migrateDb(db) {
  db.data ||= loadSeed();
  db.state ||= {};

  // Migration from older daily-cycle version: flatten all completed links into one global done list.
  if (!Array.isArray(db.state.doneLinks)) {
    const flat = new Set();
    const byDay = db.state.doneLinksByDay || {};
    Object.values(byDay).forEach(arr => Array.isArray(arr) && arr.forEach(i => flat.add(i)));
    db.state.doneLinks = Array.from(flat);
  }

  db.state = cleanState(db.state);
  return db;
}
function loadDb() { ensureDb(); return migrateDb(JSON.parse(fs.readFileSync(DB_PATH, 'utf8'))); }
function saveDb(db) { db.updatedAt = new Date().toISOString(); fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)); }
function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
function bodyJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => { data += chunk; if (data.length > 5_000_000) { req.destroy(); reject(new Error('Payload too large')); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
  });
}
function authOk(req) { return req.headers['x-admin-password'] === ADMIN_PASSWORD; }
function historyItem(db, h) {
  return {
    at: h.at,
    day: dateOnly(h.at),
    linkIdx: h.linkIdx,
    textIdx: h.textIdx,
    link: db.data.links?.[h.linkIdx] || h.link || '',
    text: db.data.texts?.[h.textIdx] || h.text || ''
  };
}
function historyReport(db, count = 3) {
  const days = recentDays(Math.min(Math.max(Number(count) || 3, 1), 365));
  const history = (db.state.history || []).map(h => historyItem(db, h)).filter(h => days.includes(h.day)).reverse();
  const daily = days.map(day => ({
    day,
    doneCount: history.filter(h => h.day === day).length
  }));
  return { daily, history };
}
function publicState(db) {
  const totalLinks = db.data.links.length;
  const totalTexts = db.data.texts.length;
  const doneLinks = new Set(db.state.doneLinks || []);
  const usedTexts = new Set(db.state.usedTexts || []);
  return {
    day: dayKey(),
    totalLinks,
    totalTexts,
    doneToday: (db.state.history || []).filter(h => dateOnly(h.at) === dayKey()).length,
    linksRemaining: Math.max(totalLinks - doneLinks.size, 0),
    textsRemaining: Math.max(totalTexts - usedTexts.size, 0),
    updatedAt: db.updatedAt
  };
}
function nextItem(db) {
  const links = db.data.links || [];
  const texts = db.data.texts || [];
  const doneSet = new Set(db.state.doneLinks || []);
  const usedSet = new Set(db.state.usedTexts || []);
  const linkCandidates = links.map((_, i) => i).filter(i => !doneSet.has(i));
  const textCandidates = texts.map((_, i) => i).filter(i => !usedSet.has(i));
  if (!links.length || !texts.length) return null;
  if (!linkCandidates.length || !textCandidates.length) return { completed: true };
  const linkIdx = linkCandidates[Math.floor(Math.random() * linkCandidates.length)];
  const textIdx = textCandidates[Math.floor(Math.random() * textCandidates.length)];
  return { linkIdx, textIdx, link: links[linkIdx], text: texts[textIdx], linkRemaining: linkCandidates.length, textRemaining: textCandidates.length };
}
function advance(db) { db.state.linkPtr = (db.state.linkPtr || 0) + 1; db.state.textPtr = (db.state.textPtr || 0) + 1; }
function serveStatic(req, res) {
  let p = req.url.split('?')[0];
  if (p === '/') p = '/index.html';
  if (p === '/admin') p = '/admin.html';
  if (p === '/premium') p = '/premium.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden', 'text/plain');
  if (!fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
  const ext = path.extname(file).toLowerCase();
  const type = ext === '.html' ? 'text/html; charset=utf-8' : ext === '.css' ? 'text/css' : ext === '.js' ? 'application/javascript' : 'text/plain';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === '/api/status') return send(res, 200, publicState(loadDb()));


    if (url.pathname === '/api/report') {
      const db = loadDb();
      const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '365', 10), 1), 365);
      return send(res, 200, { ...publicState(db), report: historyReport(db, days) });
    }

    if (url.pathname === '/api/next') {
      const db = loadDb();
      const item = nextItem(db);
      if (!item) return send(res, 400, { error: 'No links/texts loaded yet.' });
      if (item.completed) return send(res, 200, { completed: true, status: publicState(db) });
      return send(res, 200, { ...item, status: publicState(db) });
    }

    if (url.pathname === '/api/done' && req.method === 'POST') {
      const payload = await bodyJson(req);
      const db = loadDb();
      const linkIdx = Number(payload.linkIdx);
      const textIdx = Number(payload.textIdx);
      if (!Number.isInteger(linkIdx) || !Number.isInteger(textIdx)) return send(res, 400, { error: 'Missing link/text selection.' });

      if (!db.state.doneLinks.includes(linkIdx)) db.state.doneLinks.push(linkIdx);
      if (!db.state.usedTexts.includes(textIdx)) db.state.usedTexts.push(textIdx);
      db.state.history.push({
        at: new Date().toISOString(),
        linkIdx,
        textIdx,
        link: db.data.links[linkIdx] || '',
        text: db.data.texts[textIdx] || ''
      });
      saveDb(db);
      return send(res, 200, { ok: true, status: publicState(db) });
    }

    if (url.pathname === '/api/admin/login' && req.method === 'POST') {
      const payload = await bodyJson(req);
      return send(res, payload.password === ADMIN_PASSWORD ? 200 : 401, { ok: payload.password === ADMIN_PASSWORD });
    }

    if (url.pathname.startsWith('/api/admin/')) {
      if (!authOk(req)) return send(res, 401, { error: 'Wrong admin password.' });
      const db = loadDb();
      if (url.pathname === '/api/admin/data') {
        const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '3', 10), 1), 365);
        return send(res, 200, {
          ...publicState(db),
          links: db.data.links,
          texts: db.data.texts,
          doneLinkIndexes: db.state.doneLinks || [],
          usedTextIndexes: db.state.usedTexts || [],
          report: historyReport(db, days)
        });
      }
      if (url.pathname === '/api/admin/upload' && req.method === 'POST') {
        const payload = await bodyJson(req);
        const links = (payload.links || []).map(String).map(s => s.trim()).filter(Boolean);
        const texts = (payload.texts || []).map(String).map(s => s.trim()).filter(Boolean);
        if (!links.length || !texts.length) return send(res, 400, { error: 'Upload needs at least one link and one text.' });
        db.data = { links, texts };
        db.state = cleanState();
        saveDb(db);
        return send(res, 200, { ok: true, status: { ...publicState(db), report: historyReport(db) } });
      }
      if (url.pathname === '/api/admin/reset-today' && req.method === 'POST') {
        const today = dayKey();
        const todayItems = (db.state.history || []).filter(h => dateOnly(h.at) === today);
        db.state.doneLinks = (db.state.doneLinks || []).filter(i => !todayItems.some(h => h.linkIdx === i));
        db.state.usedTexts = (db.state.usedTexts || []).filter(i => !todayItems.some(h => h.textIdx === i));
        db.state.history = (db.state.history || []).filter(h => dateOnly(h.at) !== today);
        saveDb(db); return send(res, 200, { ok: true, status: { ...publicState(db), report: historyReport(db) } });
      }
      if (url.pathname === '/api/admin/reset-all' && req.method === 'POST') {
        db.state = cleanState(); saveDb(db); return send(res, 200, { ok: true, status: { ...publicState(db), report: historyReport(db) } });
      }
      if (url.pathname === '/api/admin/undo' && req.method === 'POST') {
        const last = db.state.history.pop();
        if (last) {
          db.state.doneLinks = db.state.doneLinks.filter(i => i !== last.linkIdx);
          db.state.usedTexts = db.state.usedTexts.filter(i => i !== last.textIdx);
        }
        saveDb(db); return send(res, 200, { ok: true, status: { ...publicState(db), report: historyReport(db) } });
      }
    }

    serveStatic(req, res);
  } catch (e) { send(res, 500, { error: e.message || 'Server error' }); }
});

server.listen(PORT, () => console.log(`Global Review Rotator 2.1 running on :${PORT}`));
