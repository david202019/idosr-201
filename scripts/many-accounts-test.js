'use strict';
/* Aucune limite de comptes : l'administrateur ajoute 150 stagiaires,
 * puis la liste complète est relue. */
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const store = new Map();
const redis = http.createServer((req, res) => {
  const parts = req.url.split('/').filter(Boolean).map(decodeURIComponent);
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    let result = null;
    if (parts[0] === 'get') result = store.has(parts[1]) ? store.get(parts[1]) : null;
    else if (parts[0] === 'set') { store.set(parts[1], body); result = 'OK'; }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ result }));
  });
});
async function api(port, method, p, token, body) {
  const r = await fetch(`http://localhost:${port}${p}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
(async () => {
  await new Promise(r => redis.listen(0, r));
  fs.rmSync('/tmp/idosr-201', { recursive: true, force: true });
  const srv = spawn('node', [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: '3215', VERCEL: '1',
      UPSTASH_REDIS_REST_URL: `http://localhost:${redis.address().port}`,
      UPSTASH_REDIS_REST_TOKEN: 'test-token', ADMIN_NAME: 'Admin Test', ADMIN_CIN: 'AD1111' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  try {
    for (let i = 0; i < 50; i++) {
      try { if ((await fetch('http://localhost:3215/')).ok) break; } catch { /* attente */ }
      await new Promise(r => setTimeout(r, 200));
    }
    const login = await api(3215, 'POST', '/api/login', null, { name: 'Admin Test', password: 'AD1111' });
    if (login.status !== 200) throw new Error('login admin échoué');
    const branches = ['reseaux', 'infographie', 'gestion', 'ia', 'devdigital'];
    for (let i = 1; i <= 150; i++) {
      const r = await api(3215, 'POST', '/api/users', login.json.token,
        { name: `Stagiaire Numero ${i}`, cin: 'ST' + String(10000 + i), role: 'stagiaire', branch: branches[i % 5] });
      if (r.status !== 200 && r.status !== 201) throw new Error(`ajout ${i} refusé : ${r.status} ${JSON.stringify(r.json)}`);
    }
    console.log('✓ 150 stagiaires ajoutés sans limite');
    const list = await api(3215, 'GET', '/api/users', login.json.token);
    const stagiaires = list.json.users.filter(u => u.role === 'stagiaire');
    if (stagiaires.length !== 150) throw new Error(`liste incomplète : ${stagiaires.length}/150`);
    console.log('✓ liste complète relue : 150 stagiaires (+ admin =', list.json.users.length, 'comptes)');
    const last = await api(3215, 'POST', '/api/login', null, { name: 'Stagiaire Numero 150', password: 'ST10150' });
    if (last.status !== 200) throw new Error('login du 150e stagiaire échoué');
    console.log('✓ le 150e stagiaire peut se connecter');
    console.log('Test comptes illimités : tout passe.');
  } finally { srv.kill(); redis.close(); }
})().catch(e => { console.error('ÉCHEC :', e.message); process.exit(1); });
