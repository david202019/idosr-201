'use strict';
/* Crée (ou promeut) le compte administrateur depuis le terminal —
 * il n'y a aucun formulaire de création sur la page de connexion.
 * Usage : node scripts/create-admin.js "Nom complet" CIN
 * La connexion se fait ensuite avec le nom complet et le CIN comme
 * mot de passe initial. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [name, cinRaw] = process.argv.slice(2);
if (!name || !cinRaw) {
  console.error('Usage : node scripts/create-admin.js "Nom complet" CIN');
  process.exit(1);
}
const cin = String(cinRaw).trim().toUpperCase();
const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'data', 'db.json');
fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
let db = { users: [], documents: [], sessions: {}, nextUserId: 1, nextDocId: 1 };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch { /* base neuve */ }
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
const normName = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
let user = db.users.find(u => u.cin === cin || normName(u.name) === normName(name));
if (user) {
  user.name = name; user.cin = cin; user.role = 'admin'; user.passwordHash = hashPassword(cin);
  console.log('Compte existant promu administrateur :', name);
} else {
  user = { id: db.nextUserId++, name, cin, role: 'admin', branch: null, phone: null, email: null,
    passwordHash: hashPassword(cin), createdAt: new Date().toISOString() };
  db.users.push(user);
  console.log('Administrateur créé :', name);
}
fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
console.log('Connexion : nom complet =', name, '| mot de passe = votre CIN');
