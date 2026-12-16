'use strict';
/* Test de fumée : démarre le serveur sur un port libre avec une base
 * temporaire, puis vérifie setup admin, login CIN, création d'un
 * stagiaire, refus de publication pour un stagiaire, publication PDF,
 * liste et réponse de l'assistant. */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'idosr201-'));
fs.cpSync(path.join(__dirname, '..'), tmp, { recursive: true,
  filter: s => !s.includes('node_modules') && !s.endsWith('db.json') });
const PORT = 3107, BASE = `http://localhost:${PORT}`;
const server = spawn('node', ['server.js'], { cwd: tmp,
  env: { ...process.env, PORT, ADMIN_CIN: 'TESTADMIN1', ADMIN_NAME: 'Test Admin' } });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function call(p, opts = {}, token) {
  const r = await fetch(BASE + p, { ...opts, headers: { 'Content-Type': 'application/json',
    ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
function assert(cond, label) { console.log((cond ? '✓ ' : '✗ ') + label); if (!cond) process.exitCode = 1; }
(async () => {
  try {
    await wait(700);
    const login = await call('/api/login', { method: 'POST', body: JSON.stringify({ cin: 'TESTADMIN1', password: 'TESTADMIN1' }) });
    assert(login.status === 200 && login.body.user.role === 'admin', 'login admin CIN=CIN');
    const admin = login.body.token;
    const stag = await call('/api/users', { method: 'POST', body: JSON.stringify({ name: 'Stagiaire Test', cin: 'TESTSTAG1', role: 'stagiaire' }) }, admin);
    assert(stag.status === 201, 'admin crée un stagiaire');
    const sLogin = await call('/api/login', { method: 'POST', body: JSON.stringify({ cin: 'TESTSTAG1', password: 'TESTSTAG1' }) });
    assert(sLogin.status === 200, 'login stagiaire CIN=CIN');
    // PDF minimal avec texte
    const stream = 'BT /F1 24 Tf 72 720 Td (Les VLAN segmentent le reseau local en domaines de diffusion separes.) Tj ET';
    const pdf = Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`);
    const payload = { title: 'M201 VLAN', branch: 'reseaux', module: 'M201', fileName: 'vlan.pdf',
      mimeType: 'application/pdf', dataBase64: pdf.toString('base64') };
    const refused = await call('/api/documents', { method: 'POST', body: JSON.stringify(payload) }, sLogin.body.token);
    assert(refused.status === 403, 'stagiaire ne peut pas publier');
    const pub = await call('/api/documents', { method: 'POST', body: JSON.stringify(payload) }, admin);
    assert(pub.status === 201 && pub.body.extractedChars > 20, 'admin publie un PDF, texte extrait');
    const list = await call('/api/documents', {}, sLogin.body.token);
    assert(list.body.documents.length === 1, 'stagiaire voit le document');
    const ask = await call('/api/assistant', { method: 'POST', body: JSON.stringify({ question: 'Que font les VLAN sur le reseau ?' }) }, sLogin.body.token);
    assert(/VLAN/.test(ask.body.answer), 'assistant répond depuis le document');
    console.log(process.exitCode ? 'ÉCHEC' : 'TOUS LES TESTS PASSENT');
  } finally { server.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
})();
