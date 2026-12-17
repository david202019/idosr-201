'use strict';
/* Test de persistance : mock Upstash Redis REST + redémarrage du serveur.
 * Un compte créé dans une instance doit être visible après redémarrage. */
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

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

function startServer(port, env) {
  const child = spawn('node', [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(port), VERCEL: '1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', d => process.stderr.write('[server] ' + d));
  return child;
}
async function waitUp(port) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://localhost:${port}/`); if (r.ok) return; } catch { /* pas encore */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('serveur injoignable sur ' + port);
}
async function api(port, method, p, token, body) {
  const r = await fetch(`http://localhost:${port}${p}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const assert = (cond, msg) => { if (!cond) throw new Error('ÉCHEC : ' + msg); console.log('✓', msg); };

(async () => {
  await new Promise(r => redis.listen(0, r));
  const redisUrl = `http://localhost:${redis.address().port}`;
  const env = { UPSTASH_REDIS_REST_URL: redisUrl, UPSTASH_REDIS_REST_TOKEN: 'test-token',
    ADMIN_NAME: 'Admin Test', ADMIN_CIN: 'AD1111',
    SEED_USERS: JSON.stringify([{ name: 'Seed Stagiaire', cin: 'SE2222', role: 'stagiaire', branch: 'reseaux' }]) };

  // Instance 1 : créer un stagiaire
  let srv = startServer(3211, env); await waitUp(3211);
  let login = await api(3211, 'POST', '/api/login', null, { name: 'Admin Test', password: 'AD1111' });
  assert(login.status === 200, 'connexion admin (instance 1)');
  const created = await api(3211, 'POST', '/api/users', login.json.token,
    { name: 'Persist Stagiaire', cin: 'PE3333', role: 'stagiaire', branch: 'ia' });
  assert(created.status === 200 || created.status === 201, 'stagiaire créé (instance 1)');
  srv.kill(); await new Promise(r => setTimeout(r, 300));
  require('fs').rmSync('/tmp/idosr-201', { recursive: true, force: true }); // simuler une instance Vercel neuve

  // Instance 2 (redémarrage, même Redis) : le compte doit toujours exister
  srv = startServer(3212, env); await waitUp(3212);
  login = await api(3212, 'POST', '/api/login', null, { name: 'Persist Stagiaire', password: 'PE3333' });
  assert(login.status === 200, 'stagiaire retrouvé après redémarrage (Redis)');
  login = await api(3212, 'POST', '/api/login', null, { name: 'Seed Stagiaire', password: 'SE2222' });
  assert(login.status === 200, 'compte SEED_USERS présent après redémarrage');
  srv.kill();

  require('fs').rmSync('/tmp/idosr-201', { recursive: true, force: true });
  // Sans Redis mais avec SEED_USERS : le compte seed survit aussi
  srv = startServer(3213, { ADMIN_NAME: 'Admin Test', ADMIN_CIN: 'AD1111', SEED_USERS: env.SEED_USERS });
  await waitUp(3213);
  login = await api(3213, 'POST', '/api/login', null, { name: 'Seed Stagiaire', password: 'SE2222' });
  assert(login.status === 200, 'compte SEED_USERS sans Redis');
  srv.kill();

  redis.close();
  console.log('Test de persistance : tout passe.');
})().catch(e => { console.error(e.message); process.exit(1); });
