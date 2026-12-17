'use strict';
/* IDOSR 201 — Bibliothèque numérique de l'ISTAG-YM
 * Serveur Node.js sans dépendance (bibliothèque standard uniquement),
 * stockage JSON + fichiers dans uploads/. Pensé pour un hébergement
 * simple par les formateurs : `node server.js` suffit. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { extractPdfText } = require('./lib/pdf');

const ROOT = __dirname;
// Sur Vercel le dossier du projet est en lecture seule : données dans /tmp
// (éphémère, adapté à une démo temporaire). En local/Termux : dossier du projet.
const WRITABLE = process.env.VERCEL ? path.join('/tmp', 'idosr-201') : ROOT;
const DATA_FILE = path.join(WRITABLE, 'data', 'db.json');
const UPLOADS = path.join(WRITABLE, 'uploads');
const PUBLIC = path.join(ROOT, 'public');
const PORT = process.env.PORT || 3000;
const MAX_FILE = 25 * 1024 * 1024;
const BRANCHES = ['reseaux', 'infographie', 'gestion', 'ia', 'devdigital', 'administration'];
const ROLES = ['admin', 'formateur', 'administration', 'stagiaire'];

fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });

let db = { users: [], documents: [], sessions: {}, chats: {}, nextUserId: 1, nextDocId: 1 };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch { /* première utilisation */ }
if (!db.chats) db.chats = {}; // discussions privées, une par compte

/* Persistance durable optionnelle : Upstash Redis (REST), via l'intégration
 * Vercel KV / Upstash du Marketplace. Sans ces variables, stockage fichier
 * local (Termux) ou /tmp éphémère (Vercel) comme avant. Toute la base JSON
 * (comptes, discussions, métadonnées des documents) tient dans une seule clé. */
const REDIS_URL = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').replace(/\/$/, '');
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
const REDIS_KEY = process.env.REDIS_DB_KEY || 'idosr201:db';
async function redisCmd(...args) {
  const r = await fetch(REDIS_URL + '/' + args.map(encodeURIComponent).join('/'),
    { headers: { Authorization: 'Bearer ' + REDIS_TOKEN } });
  if (!r.ok) throw new Error('Redis HTTP ' + r.status);
  return (await r.json()).result;
}
let saveTimer = null, savePending = null, saveDirty = false;
function save() {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); } catch { /* /tmp seulement */ }
  if (!REDIS_URL || !REDIS_TOKEN) return;
  saveDirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; flushSave(); }, 200);
}
function flushSave() {
  if (!REDIS_URL || !REDIS_TOKEN || !saveDirty) return savePending || Promise.resolve();
  saveDirty = false;
  // Aucune limite de comptes : si la base grossit (textes de cours en cache),
  // on tronque les textes dans l'instantané Redis, jamais les comptes.
  let snapshot = JSON.stringify(db);
  if (snapshot.length > 7500000) {
    const trim = n => JSON.stringify({ ...db, documents: db.documents.map(d => ({ ...d, text: String(d.text || '').slice(0, n) })) });
    snapshot = trim(50000);
    if (snapshot.length > 7500000) snapshot = trim(10000);
  }
  savePending = (async () => {
    try {
      const r = await fetch(REDIS_URL + '/set/' + encodeURIComponent(REDIS_KEY),
        { method: 'POST', headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'text/plain' }, body: snapshot });
      if (!r.ok) throw new Error('Redis HTTP ' + r.status);
    } catch (e) { saveDirty = true; console.log('Sauvegarde Redis échouée :', e.message); }
  })();
  return savePending;
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(calc, Buffer.from(hash, 'hex'));
}
const normCin = c => String(c || '').trim().toUpperCase();
// Nom complet insensible à la casse, aux accents et aux espaces multiples.
const normName = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function publicUser(u) {
  return u && { id: u.id, name: u.name, cin: u.cin, role: u.role, branch: u.branch || null, phone: u.phone || null, email: u.email || null };
}
function createUser({ name, cin, role, branch }) {
  const user = { id: db.nextUserId++, name, cin: normCin(cin), role, branch: branch || null,
    phone: null, email: null, passwordHash: hashPassword(normCin(cin)), createdAt: new Date().toISOString() };
  db.users.push(user); save(); return user;
}
async function initDb() {
  if (REDIS_URL && REDIS_TOKEN) {
    try {
      const stored = await redisCmd('get', REDIS_KEY);
      if (stored) { db = { users: [], documents: [], sessions: {}, chats: {}, nextUserId: 1, nextDocId: 1, ...JSON.parse(stored) }; if (!db.chats) db.chats = {}; }
      else save(); // première fois : on pousse l'état local dans Redis
      console.log('Persistance Redis active');
    } catch (e) { console.log('Redis illisible, stockage local :', e.message); }
  }
// Premier administrateur : variables d'environnement, jamais dans Git.
if (!db.users.some(u => u.role === 'admin') && process.env.ADMIN_CIN) {
  const u = createUser({ name: process.env.ADMIN_NAME || 'Administrateur', cin: process.env.ADMIN_CIN, role: 'admin' });
  if (process.env.ADMIN_PASSWORD) { u.passwordHash = hashPassword(process.env.ADMIN_PASSWORD); save(); }
  console.log('Compte administrateur créé pour', u.name);
}

// Comptes de démo persistants : SEED_USERS='[{"name":"...","cin":"...","role":"stagiaire","branch":"reseaux"}]'
// Fusionnés à chaque démarrage (idempotent) : ils survivent même sans Redis.
try {
  const seeds = JSON.parse(process.env.SEED_USERS || '[]');
  let added = 0;
  for (const sd of Array.isArray(seeds) ? seeds : []) {
    if (!sd || !sd.name || !sd.cin) continue;
    const role = ROLES.includes(sd.role) ? sd.role : 'stagiaire';
    const branch = BRANCHES.includes(sd.branch) ? sd.branch : null;
    const existing = db.users.find(u => u.cin === normCin(sd.cin) || normName(u.name) === normName(sd.name));
    if (existing) { existing.role = role; if (branch) existing.branch = branch; }
    else { createUser({ name: String(sd.name), cin: sd.cin, role, branch }); added++; }
  }
  if (seeds.length) { save(); console.log('SEED_USERS :', seeds.length, 'compte(s),', added, 'nouveau(x)'); }
} catch (e) { console.log('SEED_USERS invalide :', e.message); }

// Démo Vercel : catalogue des 25 cours OFPPT (métadonnées + liens sources,
// sans les PDF dans Git) pour que la bibliothèque ne démarre pas vide.
if (process.env.VERCEL && !db.documents.length) {
  try {
    const idx = fs.readFileSync(path.join(ROOT, 'lessons', 'INDEX.md'), 'utf8');
    const branchOf = f => /Réseaux/.test(f) ? 'reseaux' : /Infographie|Digital Design/.test(f) ? 'infographie'
      : /Gestion|Commerce|Marketing/.test(f) ? 'gestion' : /Intelligence Artificielle/.test(f) ? 'ia'
      : /Développement Digital/.test(f) ? 'devdigital' : null;
    for (const line of idx.split('\n')) {
      const c = line.split('|').map(x => x.trim());
      if (c.length < 7 || !/^https?:\/\//.test(c[6]) || c[1] === 'Titre') continue;
      const branch = branchOf(c[2]); if (!branch) continue;
      const size = parseFloat((c[5].match(/([\d.]+) Mo/) || [])[1] || 0);
      db.documents.push({ id: db.nextDocId++, title: c[1], branch,
        module: c[3] === '—' ? null : c[3], description: c[2],
        fileName: (c[4].match(/`([^`]+)`/) || [])[1]?.split('/').pop() || 'cours.pdf',
        mimeType: 'application/pdf', sizeBytes: Math.round(size * 1048576),
        authorId: 0, authorName: 'OFPPT', authorRole: 'administration', downloads: 0,
        createdAt: new Date().toISOString(), file: null, sourceUrl: c[6],
        text: c[1] + ' ' + c[2] + ' ' + c[3] });
    }
    if (db.documents.length) { save(); console.log('Catalogue démo :', db.documents.length, 'cours'); }
  } catch (e) { console.log('Catalogue démo non chargé :', e.message); }
}
  await flushSave();
}
const ready = initDb().catch(e => console.log('Initialisation :', e.message));

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > MAX_FILE * 1.4) { reject(new Error('Fichier trop volumineux (25 Mo max)')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('JSON invalide')); } });
    req.on('error', reject);
  });
}
function authUser(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const s = db.sessions[token];
  if (!s || s.expires < Date.now()) return null;
  return db.users.find(u => u.id === s.userId) || null;
}
function newSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[token] = { userId: user.id, expires: Date.now() + 7 * 24 * 3600 * 1000 };
  save(); return token;
}
const canPublish = u => u && (u.role === 'admin' || u.role === 'formateur' || u.role === 'administration');

/* ---------- Assistant : extractif par défaut, IA si AI_API_KEY ---------- */
const STOP = new Set('le la les de des du un une et est dans que qui pour sur avec par au aux en ce cette ces il elle nous vous ils sont être avoir plus pas mais ou où donc alors comme chez entre vers très aussi même tout tous toute toutes the and for with that this from are was were has have had not but you your can will would there their what when which who whom how all any each other some such only over under again further then once here about into through during before after above below between out off own same than too very just should now في من إلى على أن إن ما لا لم لن هو هي كان كانت يكون تكون هذا هذه ذلك تلك الذي التي مع عند لدى بين غير كل أي بعد قبل شرح ليا درس بغيت شنو explain lesson cours'.split(/\s+/));
const fold = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function keywords(q) {
  return [...new Set(fold(q).split(/[^a-z0-9\u0600-\u06ff]+/).filter(w => w.length > 2 && !STOP.has(w)))];
}
function scoreText(text, words) {
  const t = fold(text);
  return words.reduce((s, w) => s + (t.split(w).length - 1), 0);
}
const BOILER = /copyright|webforce|modalit|tout droit|sommaire|guide de soutien|version pdf|contenus? téléchargeables?|ressources en lignes?|résumé théorique|élaboré par|elaboré par|équipe de rédaction|equipe de rédaction|formateur à|formatrice/i;
// Phrases propres et lisibles d'un texte extrait de PDF (sans ###, sans
// lignes de sommaire/copyright, sans glyphes illisibles, sans doublons).
function cleanSentences(text) {
  const raw = String(text || '').replace(/#{1,6}\s*/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
  const parts = [];
  for (const line of raw.split(/\n+/)) {
    for (const sent of line.split(/(?<=[.!؟?])\s+/)) parts.push(sent);
  }
  const seen = new Set(), out = [];
  for (const part of parts) {
    const s = part.replace(/\s+/g, ' ').trim().replace(/^[\d\s.)\-–—•·]+/, '').trim();
    if (s.length < 45 || s.length > 280) continue;
    const words = s.split(/\s+/);
    if (words.length < 8) continue;
    const letters = (s.match(/[a-zà-ÿ\u0600-\u06ff]/gi) || []).length;
    if (letters / s.length < 0.62) continue;
    if (words.filter(w => w.length === 1).length / words.length > 0.25) continue;
    if (BOILER.test(s)) continue;
    if ((s.match(/[\[\]µ^~|\\]/g) || []).length > 1) continue;
    const key = fold(s).slice(0, 90);
    if (seen.has(key)) continue;
    seen.add(key); out.push(s);
  }
  return out;
}
function bestPassages(text, words, n = 3) {
  return cleanSentences(text).map(s => ({ s, score: scoreText(s, words) }))
    .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, n).map(x => x.s);
}
function summarize(text, words = []) {
  const sentences = cleanSentences(text);
  if (!sentences.length) return '';
  const freq = {};
  keywords(sentences.join(' ').slice(0, 30000)).forEach(w => freq[w] = (freq[w] || 0) + 1);
  return sentences.map((s, i) => ({ s, i, score: keywords(s).reduce((a, w) => a + (freq[w] || 0), 0) + scoreText(s, words) * 8 }))
    .sort((a, b) => b.score - a.score).slice(0, 6).sort((a, b) => a.i - b.i).map(x => x.s).join(' ');
}
const detectLang = q => /[\u0600-\u06ff]/.test(q) ? 'ar'
  : /\b(what|how|explain|lesson|summary|please)\b/i.test(q) ? 'en' : 'fr';
// Explication structurée d'un cours à partir de son texte réel : sujet,
// objectifs (sommaire) et points clés extraits, dans la langue demandée.
function explainDoc(doc, words, lang) {
  const sentences = cleanSentences(doc.text);
  const freq = {};
  keywords(sentences.join(' ').slice(0, 40000)).forEach(w => freq[w] = (freq[w] || 0) + 1);
  const DEF = /est |permet|objectif|définition|consiste|sert à|grâce à|afin de|il s'agit/i;
  const scored = sentences.map((s, i) => ({ s, i,
    score: keywords(s).reduce((a, w) => a + Math.min(freq[w] || 0, 12), 0)
      + scoreText(s, words) * 10 + (DEF.test(s) ? 25 : 0)
      + (i < sentences.length * 0.2 ? 15 : 0) }))
    .sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of scored) {
    if (picked.length >= 7) break;
    const cw = new Set(keywords(c.s));
    const dup = picked.some(p => { const pw = keywords(p.s);
      return pw.filter(w => cw.has(w)).length / Math.max(pw.length, 1) > 0.55; });
    if (!dup) picked.push(c);
  }
  picked.sort((a, b) => a.i - b.i);
  // Objectifs du sommaire : lignes numérotées lisibles du début du document.
  const objectives = [];
  const head = String(doc.text).slice(0, 8000).replace(/\s+/g, ' ');
  for (const m of head.matchAll(/\b\d+\.\s+(?=[A-ZÀ-Þ])/g)) {
    const rest = head.slice(m.index + m[0].length).split(/\s+/);
    const words = [];
    for (const w of rest) {
      if (/^(UX|UI)$/.test(w)) { words.push(w); continue; }
      if (!/^[A-Za-zÀ-ÿ][A-Za-zà-ÿ'’-]{1,}$/.test(w) || words.join(' ').length > 65) break;
      words.push(w);
    }
    const o = words.join(' ').trim();
    if (o.split(' ').length >= 3 && !BOILER.test(o) && !objectives.includes(o)) objectives.push(o);
    if (objectives.length >= 4) break;
  }
  const points = picked.map(p => '• ' + p.s.replace(/\.?$/, '.')).join('\n');
  const objs = objectives.length ? objectives.map(o => '• ' + o).join('\n') : '';
  if (lang === 'ar') return `📘 درس ${doc.title}\n\n` +
    (objs ? `🎯 شنو غادي تتعلم في هاد الدرس:\n${objs}\n\n` : '') +
    `🔑 النقاط الأساسية من الدرس:\n${points}\n\n` +
    `بغيتي نشرح ليك شي جزء بالتفصيل؟ سولني عليه، ولا افتح الدرس كامل من المكتبة بـ « Lire ».`;
  if (lang === 'en') return `📘 Lesson ${doc.title}\n\n` +
    (objs ? `🎯 What you will learn:\n${objs}\n\n` : '') +
    `🔑 Key points from the lesson:\n${points}\n\n` +
    `Want a part explained in detail? Ask me, or open the full lesson with “Read”.`;
  return `📘 Cours ${doc.title}\n\n` +
    (objs ? `🎯 Ce que vous allez apprendre :\n${objs}\n\n` : '') +
    `🔑 Points essentiels du cours :\n${points}\n\n` +
    `Voulez-vous qu'une partie soit expliquée en détail ? Demandez-la-moi, ou ouvrez le cours complet avec « Lire ».`;
}
// Catalogue démo (Vercel) : le texte n'est que des métadonnées. On télécharge
// le PDF source à la demande, on extrait son texte et on le met en cache.
const docTextCache = new Map();
async function ensureDocText(doc) {
  if (doc.text && doc.text.length > 800) return true;
  if (!doc.sourceUrl) return !!(doc.text && doc.text.length > 200);
  if (!docTextCache.has(doc.id)) {
    docTextCache.set(doc.id, (async () => {
      const r = await fetch(doc.sourceUrl, { redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 IDOSR-201' },
        signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.subarray(0, 4).toString() !== '%PDF') throw new Error('pas un PDF');
      const text = extractPdfText(buf, 60000);
      if (text.length < 800) throw new Error('texte illisible');
      doc.text = text; save();
      return true;
    })().catch(e => { docTextCache.delete(doc.id); throw e; }));
  }
  return docTextCache.get(doc.id);
}
async function aiAnswer(question, context, imageDataUrl) {
  const key = process.env.AI_API_KEY;
  if (!key) return null;
  const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const content = [{ type: 'text', text:
    `Tu es l'assistant de la bibliothèque IDOSR 201 (ISTAG-YM). Réponds dans la langue de l'utilisateur (darija marocaine si la question est en darija/arabe), uniquement à partir du contenu fourni ci-dessous. Explique vraiment le cours à un stagiaire : de quoi il parle, les points clés, simplement et de façon structurée. Ne répète jamais seulement le titre. Si l'information n'y est pas, dis-le clairement.\n\nCONTENU:\n${context.slice(0, 24000)}\n\nQUESTION: ${question}` }];
  if (imageDataUrl) content.push({ type: 'image_url', image_url: { url: imageDataUrl } });
  const r = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model: process.env.AI_MODEL || 'gpt-4o-mini', messages: [{ role: 'user', content }] })
  });
  if (!r.ok) throw new Error('AI API ' + r.status);
  const j = await r.json();
  return j.choices?.[0]?.message?.content || null;
}
// Discussion privée par compte : chaque utilisateur ne voit que la sienne.
function recordChat(userId, role, text, sources) {
  const list = db.chats[userId] || (db.chats[userId] = []);
  list.push({ role, text, sources: sources || [], at: new Date().toISOString() });
  if (list.length > 200) list.splice(0, list.length - 200);
  save();
}

/* ---------- Routes API ---------- */
const routes = {
  // Connexion unique : nom complet + mot de passe (initialement le CIN).
  'POST /api/login': async (req, res) => {
    const { name, password } = await readBody(req);
    const pw = String(password || '');
    const candidates = db.users.filter(x => normName(x.name) === normName(name));
    // Le mot de passe initial est le CIN : accepté en majuscules ou minuscules.
    const u = candidates.find(x => checkPassword(pw, x.passwordHash) || checkPassword(normCin(pw), x.passwordHash));
    if (!u) return send(res, 401, { error: 'Nom complet ou mot de passe (CIN) incorrect' });
    send(res, 200, { token: newSession(u), user: publicUser(u) });
  },
  'POST /api/logout': (req, res) => {
    delete db.sessions[(req.headers.authorization || '').replace(/^Bearer\s+/i, '')]; save();
    send(res, 200, { ok: true });
  },
  'GET /api/me': (req, res) => send(res, 200, { user: publicUser(authUser(req)) }),
  // Mot de passe oublié : vérifie CIN + téléphone/e-mail exactement lié.
  // Aucun SMS/e-mail n'est envoyé par cette version (pas de canal d'envoi).
  'POST /api/forgot-password': async (req, res) => {
    const { cin, contact, newPassword } = await readBody(req);
    const u = db.users.find(x => x.cin === normCin(cin));
    const c = String(contact || '').trim().toLowerCase();
    const okContact = u && ((u.phone && u.phone.replace(/\s/g, '') === c.replace(/\s/g, '')) ||
      (u.email && u.email.toLowerCase() === c));
    if (!okContact) return send(res, 400, { error: 'CIN ou contact lié incorrect. Liez d\'abord un téléphone ou un e-mail dans « Mon compte », ou demandez à l\'administrateur.' });
    if (!newPassword || String(newPassword).length < 4) return send(res, 400, { error: 'Nouveau mot de passe trop court' });
    u.passwordHash = hashPassword(String(newPassword)); save();
    send(res, 200, { ok: true });
  },
  'POST /api/my-contact': async (req, res) => {
    const u = authUser(req); if (!u) return send(res, 401, { error: 'Non connecté' });
    const { phone, email, newPassword } = await readBody(req);
    if (phone !== undefined) {
      const p = String(phone).replace(/[\s-]/g, '');
      if (p && !/^(\+212|0)([5-7]\d{8})$/.test(p)) return send(res, 400, { error: 'Numéro marocain invalide (+212…)' });
      u.phone = p ? '+212' + p.replace(/^\+212|^0/, '') : null;
    }
    if (email !== undefined) {
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'E-mail invalide' });
      u.email = email || null;
    }
    if (newPassword) u.passwordHash = hashPassword(String(newPassword));
    save(); send(res, 200, { user: publicUser(u) });
  },
  'GET /api/users': (req, res) => {
    const u = authUser(req);
    if (!u || u.role !== 'admin') return send(res, 403, { error: 'Administrateur uniquement' });
    send(res, 200, { users: db.users.map(publicUser) });
  },
  'POST /api/users': async (req, res) => {
    const u = authUser(req);
    if (!u || u.role !== 'admin') return send(res, 403, { error: 'Administrateur uniquement' });
    const { name, cin, role, branch } = await readBody(req);
    if (!name || !normCin(cin) || !ROLES.includes(role)) return send(res, 400, { error: 'Nom, CIN et rôle valides requis' });
    if (db.users.some(x => x.cin === normCin(cin))) return send(res, 409, { error: 'Ce CIN existe déjà' });
    if (db.users.some(x => normName(x.name) === normName(name))) return send(res, 409, { error: 'Ce nom complet existe déjà (la connexion se fait par le nom)' });
    send(res, 201, { user: publicUser(createUser({ name, cin, role, branch })) });
  },
  'DELETE /api/users/:id': (req, res, p) => {
    const u = authUser(req);
    if (!u || u.role !== 'admin') return send(res, 403, { error: 'Administrateur uniquement' });
    if (Number(p.id) === u.id) return send(res, 400, { error: 'Impossible de supprimer son propre compte' });
    db.users = db.users.filter(x => x.id !== Number(p.id)); delete db.chats[p.id]; save();
    send(res, 200, { ok: true });
  },
  'POST /api/users/:id/reset-password': (req, res, p) => {
    const u = authUser(req);
    if (!u || u.role !== 'admin') return send(res, 403, { error: 'Administrateur uniquement' });
    const t = db.users.find(x => x.id === Number(p.id));
    if (!t) return send(res, 404, { error: 'Compte introuvable' });
    t.passwordHash = hashPassword(t.cin); save();
    send(res, 200, { ok: true });
  },
  'GET /api/documents': (req, res) => {
    const u = authUser(req); if (!u) return send(res, 401, { error: 'Non connecté' });
    const docs = db.documents
      .filter(d => u.role !== 'stagiaire' || d.branch !== 'administration')
      .map(({ text, file, ...d }) => d)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    send(res, 200, { documents: docs });
  },
  'POST /api/documents': async (req, res) => {
    const u = authUser(req);
    if (!canPublish(u)) return send(res, 403, { error: 'Seuls l\'administrateur et les formateurs peuvent publier' });
    const { title, branch, module, description, fileName, mimeType, dataBase64 } = await readBody(req);
    if (!title || !BRANCHES.includes(branch) || !dataBase64) return send(res, 400, { error: 'Titre, filière et fichier requis' });
    if (branch === 'administration' && u.role === 'formateur') return send(res, 403, { error: 'Section Administration réservée' });
    const buf = Buffer.from(dataBase64, 'base64');
    if (buf.length > MAX_FILE) return send(res, 413, { error: 'Fichier trop volumineux (25 Mo max)' });
    const ext = path.extname(fileName || '').toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
    const stored = Date.now() + '-' + crypto.randomBytes(6).toString('hex') + ext;
    fs.writeFileSync(path.join(UPLOADS, stored), buf);
    const isPdf = mimeType === 'application/pdf' || ext === '.pdf';
    const doc = { id: db.nextDocId++, title, branch, module: module || null, description: description || '',
      fileName: fileName || stored, mimeType: mimeType || 'application/octet-stream', sizeBytes: buf.length,
      authorId: u.id, authorName: u.name, authorRole: u.role, downloads: 0,
      createdAt: new Date().toISOString(), file: stored,
      text: isPdf ? extractPdfText(buf) : '' };
    db.documents.push(doc); save();
    const { text, file, ...pub } = doc;
    send(res, 201, { document: pub, extractedChars: text.length });
  },
  'DELETE /api/documents/:id': (req, res, p) => {
    const u = authUser(req); if (!u) return send(res, 401, { error: 'Non connecté' });
    const d = db.documents.find(x => x.id === Number(p.id));
    if (!d) return send(res, 404, { error: 'Document introuvable' });
    if (u.role !== 'admin' && d.authorId !== u.id) return send(res, 403, { error: 'Suppression réservée à l\'auteur ou à l\'administrateur' });
    try { if (d.file) fs.unlinkSync(path.join(UPLOADS, d.file)); } catch { /* déjà absent */ }
    db.documents = db.documents.filter(x => x.id !== d.id); save();
    send(res, 200, { ok: true });
  },
  'GET /api/chat': (req, res) => {
    const u = authUser(req); if (!u) return send(res, 401, { error: 'Non connecté' });
    send(res, 200, { messages: db.chats[u.id] || [] });
  },
  'DELETE /api/chat': (req, res) => {
    const u = authUser(req); if (!u) return send(res, 401, { error: 'Non connecté' });
    db.chats[u.id] = []; save();
    send(res, 200, { ok: true });
  },
  'POST /api/assistant': async (req, res) => {
    const u = authUser(req); if (!u) return send(res, 401, { error: 'Non connecté' });
    const { question, attachment } = await readBody(req);
    const q = String(question || '').trim();
    if (!q && !attachment) return send(res, 400, { error: 'Question vide' });
    const lang = detectLang(q);
    const words = keywords(q);
    const reply = (answer, sources = []) => {
      recordChat(u.id, 'user', q || ('📎 ' + (attachment?.fileName || 'fichier')));
      recordChat(u.id, 'bot', answer, sources);
      return send(res, 200, { answer, sources });
    };
    if (attachment?.dataBase64) {
      const buf = Buffer.from(attachment.dataBase64, 'base64');
      if (String(attachment.mimeType).startsWith('image/')) {
        const url = `data:${attachment.mimeType};base64,${attachment.dataBase64}`;
        const ai = await aiAnswer(q || 'Décris et analyse cette image.', '', url).catch(() => null);
        return reply(ai || (lang === 'ar'
          ? 'نقدر نحلل الصور غير إلا كانت clé IA مهيأة في السيرفر (AI_API_KEY). صيفط ليا PDF ولا سولني على الدروس المنشورة.'
          : 'Je peux analyser les images lorsque la clé IA du serveur est configurée (AI_API_KEY). En attendant, envoyez-moi un PDF ou posez une question sur les cours publiés.'));
      }
      const context = attachment.mimeType === 'application/pdf' ? extractPdfText(buf, 60000) : '';
      if (!context || context.length < 200)
        return reply(lang === 'ar' ? 'ما قدرتش نقرا النص ديال هاد PDF (يمكن مسحوب كصورة). جرب ملف آخر.'
          : 'Je n\'ai pas pu lire le texte de ce PDF (peut-être scanné en image). Essayez un autre fichier.');
      const ai = await aiAnswer(q || 'Explique ce document.', context).catch(() => null);
      if (ai) return reply(ai);
      const fakeDoc = { title: attachment.fileName || 'Document joint', text: context };
      return reply(explainDoc(fakeDoc, words, lang));
    }
    const visible = db.documents.filter(d => u.role !== 'stagiaire' || d.branch !== 'administration');
    // Module demandé explicitement (« m106 », « درس 106 ») : priorité absolue.
    const modMatch = q.match(/\bm\s*-?\s*(\d{3})\b/i) || q.match(/\b(\d{3})\b/);
    const modCode = modMatch ? 'M' + modMatch[1] : null;
    let ranked = modCode ? visible.filter(d => fold(d.module) === fold(modCode)) : [];
    if (!ranked.length) {
      ranked = visible.map(d => ({ d, score: scoreText(d.title + ' ' + (d.module || ''), words) * 10
          + Math.min(scoreText(d.text, words), 30) }))
        .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map(x => x.d);
    } else ranked = ranked.slice(0, 2);
    if (!ranked.length)
      return reply(lang === 'ar'
        ? 'ما لقيتش هاد المعلومة في الدروس المنشورة في المكتبة. جرب باسم الموديل (مثلا M201) ولا بكلمة من الدرس.'
        : 'Je ne trouve pas cette information dans les documents publiés de la bibliothèque. Essayez avec le nom du module (ex. M201) ou un mot-clé du cours.');
    const sources = ranked.map(d => ({ id: d.id, title: d.title, branch: d.branch, module: d.module }));
    // Texte réel des cours (téléchargement à la demande pour le catalogue démo).
    const ready = [];
    for (const d of ranked) {
      try { if (await ensureDocText(d)) ready.push(d); } catch { /* source injoignable */ }
    }
    if (!ready.length)
      return reply(lang === 'ar'
        ? `لقيت الدرس « ${ranked[0].title} » ولكن ما قدرتش نحمل النص ديالو دابا باش نشرحو ليك. افتحو من المكتبة بـ « Lire » ولا « Télécharger »، وعاود سولني من بعد.`
        : `J'ai trouvé le cours « ${ranked[0].title} » mais je n'ai pas pu charger son texte pour l'expliquer maintenant. Ouvrez-le depuis la bibliothèque avec « Lire » ou « Télécharger », puis redemandez-moi.`, sources);
    const wantsExplain = /شرح|expliqu|résum|resume|summary|لخص|ملخص|شنو|c'est quoi|what is|présent/i.test(q) || !!modCode;
    const context = ready.map(d => d.title + '\n' + cleanSentences(d.text).slice(0, 120).join(' ')).join('\n\n');
    const ai = await aiAnswer(q, context).catch(() => null);
    if (ai) return reply(ai, sources);
    if (wantsExplain) return reply(ready.map(d => explainDoc(d, words, lang)).join('\n\n———\n\n'), sources);
    const passages = ready.flatMap(d => bestPassages(d.text, words, 3));
    return reply((lang === 'ar' ? 'من الدروس المنشورة:\n\n' : lang === 'en' ? 'From the published lessons:\n\n' : 'D\'après les documents publiés :\n\n')
      + (passages.length ? passages.map(p => '• ' + p).join('\n') : summarize(context, words)), sources);
  }
};

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const handler = async (req, res) => {
  await ready;
  // Ne terminer la réponse qu'après la sauvegarde Redis des mutations.
  const origEnd = res.end.bind(res);
  let ended = false;
  res.end = (...a) => { if (ended) return; ended = true; flushSave().finally(() => origEnd(...a)); };
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    // Fichiers des documents : lecture / téléchargement (connecté uniquement)
    const fileMatch = pathname.match(/^\/api\/documents\/(\d+)\/file$/);
    if (fileMatch && req.method === 'GET') {
      const u = authUser(req) || (() => { const t = url.searchParams.get('token');
        const s = t && db.sessions[t]; return s && s.expires > Date.now() ? db.users.find(x => x.id === s.userId) : null; })();
      if (!u) return send(res, 401, { error: 'Non connecté' });
      const d = db.documents.find(x => x.id === Number(fileMatch[1]));
      if (!d || (u.role === 'stagiaire' && d.branch === 'administration')) return send(res, 404, { error: 'Document introuvable' });
      if (url.searchParams.get('download')) { d.downloads++; save(); }
      if (!d.file && d.sourceUrl) { res.writeHead(302, { Location: d.sourceUrl }); return res.end(); }
      const fp = path.join(UPLOADS, d.file);
      if (!fs.existsSync(fp)) return send(res, 404, { error: 'Fichier absent' });
      res.writeHead(200, { 'Content-Type': d.mimeType,
        'Content-Disposition': `${url.searchParams.get('download') ? 'attachment' : 'inline'}; filename="${encodeURIComponent(d.fileName)}"` });
      return fs.createReadStream(fp).pipe(res);
    }
    for (const [pattern, handler] of Object.entries(routes)) {
      const [method, routePath] = pattern.split(' ');
      if (method !== req.method) continue;
      const regex = new RegExp('^' + routePath.replace(/:[^/]+/g, '([^/]+)') + '$');
      const m = pathname.match(regex);
      if (m) {
        const params = {};
        (routePath.match(/:([^/]+)/g) || []).forEach((k, i) => params[k.slice(1)] = m[i + 1]);
        return await handler(req, res, params);
      }
    }
    if (pathname.startsWith('/api/')) return send(res, 404, { error: 'Route introuvable' });
    const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
    const fp = path.join(PUBLIC, rel);
    if (!fp.startsWith(PUBLIC) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      return res.end(fs.readFileSync(path.join(PUBLIC, 'index.html')));
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { send(res, 500, { error: e.message }); }
};
const server = http.createServer(handler);
if (require.main === module) server.listen(PORT, () => console.log(`IDOSR 201 : http://localhost:${PORT}`));
module.exports = { server, handler, ready };
