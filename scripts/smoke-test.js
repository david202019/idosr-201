'use strict';
/* Test de fumée : démarre le serveur sur un port libre avec une base
 * temporaire, puis vérifie login nom complet + CIN, création stagiaire/formateur,
 * refus de publication pour un stagiaire, interfaces par rôle, publication PDF,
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
    const login = await call('/api/login', { method: 'POST', body: JSON.stringify({ name: '  test   ADMIN ', password: 'testadmin1' }) });
    assert(login.status === 200 && login.body.user.role === 'admin', 'login admin nom complet (casse/espaces) + CIN minuscules');
    const bad = await call('/api/login', { method: 'POST', body: JSON.stringify({ name: 'Test Admin', password: 'WRONG' }) });
    assert(bad.status === 401, 'mauvais mot de passe refusé');
    const page = await (await fetch(BASE + '/')).text();
    assert(page.includes('id="login-name"') && !page.includes('setup') && !page.includes('login-cin'), 'page : un seul formulaire, nom complet, aucun setup admin');
    assert(page.includes('id="chat-menu-btn"') && page.includes('id="clear-chat"'), 'page : menu ☰ du chat avec Effacer la discussion');
    const admin = login.body.token;
    const stag = await call('/api/users', { method: 'POST', body: JSON.stringify({ name: 'Stagiaire Test', cin: 'TESTSTAG1', role: 'stagiaire' }) }, admin);
    assert(stag.status === 201, 'admin crée un stagiaire');
    const sLogin = await call('/api/login', { method: 'POST', body: JSON.stringify({ name: 'Stagiaire Test', password: 'TESTSTAG1' }) });
    assert(sLogin.status === 200 && sLogin.body.user.role === 'stagiaire', 'login stagiaire nom + CIN');
    const form = await call('/api/users', { method: 'POST', body: JSON.stringify({ name: 'Formateur Test', cin: 'TESTFORM1', role: 'formateur' }) }, admin);
    assert(form.status === 201, 'admin crée un formateur');
    const fLogin = await call('/api/login', { method: 'POST', body: JSON.stringify({ name: 'formateur test', password: 'TESTFORM1' }) });
    assert(fLogin.status === 200 && fLogin.body.user.role === 'formateur', 'login formateur nom + CIN');
    const stagUsers = await call('/api/users', {}, sLogin.body.token);
    const formUsers = await call('/api/users', {}, fLogin.body.token);
    assert(stagUsers.status === 403 && formUsers.status === 403, 'Comptes & CIN : admin uniquement (stagiaire/formateur refusés)');
    // PDF minimal avec texte
    const stream = 'BT /F1 24 Tf 72 720 Td (Les VLAN segmentent le reseau local en domaines de diffusion separes.) Tj ET';
    const pdf = Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`);
    const payload = { title: 'M201 VLAN', branch: 'reseaux', module: 'M201', fileName: 'vlan.pdf',
      mimeType: 'application/pdf', dataBase64: pdf.toString('base64') };
    const refused = await call('/api/documents', { method: 'POST', body: JSON.stringify(payload) }, sLogin.body.token);
    assert(refused.status === 403, 'stagiaire ne peut pas publier');
    const pub = await call('/api/documents', { method: 'POST', body: JSON.stringify(payload) }, fLogin.body.token);
    assert(pub.status === 201 && pub.body.extractedChars > 20, 'formateur publie un PDF, texte extrait');
    const list = await call('/api/documents', {}, sLogin.body.token);
    assert(list.body.documents.length === 1, 'stagiaire voit le document');
    const ask = await call('/api/assistant', { method: 'POST', body: JSON.stringify({ question: 'Que font les VLAN sur le reseau ?' }) }, sLogin.body.token);
    assert(/VLAN/.test(ask.body.answer), 'assistant répond depuis le document');
    // Discussion privée par compte : le stagiaire a la sienne, le formateur non.
    const stagChat = await call('/api/chat', {}, sLogin.body.token);
    assert(stagChat.body.messages.length === 2 && /VLAN/.test(stagChat.body.messages[0].text), 'chat du stagiaire enregistré pour lui seul');
    const formChat = await call('/api/chat', {}, fLogin.body.token);
    assert(formChat.body.messages.length === 0, 'chat invisible pour un autre compte');
    await call('/api/assistant', { method: 'POST', body: JSON.stringify({ question: 'Explique le cours M201' }) }, fLogin.body.token);
    const formChat2 = await call('/api/chat', {}, fLogin.body.token);
    const stagChat2 = await call('/api/chat', {}, sLogin.body.token);
    assert(formChat2.body.messages.length === 2 && stagChat2.body.messages.length === 2, 'chaque compte garde sa propre discussion');
    const cleared = await call('/api/chat', { method: 'DELETE' }, sLogin.body.token);
    const stagChat3 = await call('/api/chat', {}, sLogin.body.token);
    const formChat3 = await call('/api/chat', {}, fLogin.body.token);
    assert(cleared.status === 200 && stagChat3.body.messages.length === 0 && formChat3.body.messages.length === 2, 'Effacer la discussion : ne vide que son propre chat');
    console.log(process.exitCode ? 'ÉCHEC' : 'TOUS LES TESTS PASSENT');
  } finally { server.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
})();
