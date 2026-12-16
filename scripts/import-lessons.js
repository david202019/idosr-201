'use strict';
/* Importe les PDF placés dans lessons/<filiere>/ vers la bibliothèque.
 * Usage : ADMIN_CIN=... ADMIN_PASSWORD=... node scripts/import-lessons.js [url]
 * Les PDF des cours ne sont pas versionnés dans Git (voir lessons/INDEX.md). */
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:3000';
const FOLDERS = { 'systemes-reseaux': 'reseaux', infographie: 'infographie', gestion: 'gestion', 'intelligence-artificielle': 'ia' };
(async () => {
  const login = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cin: process.env.ADMIN_CIN, password: process.env.ADMIN_PASSWORD || process.env.ADMIN_CIN }) });
  const { token, error } = await login.json();
  if (!token) { console.error('Connexion admin impossible :', error); process.exit(1); }
  let count = 0;
  for (const [folder, branch] of Object.entries(FOLDERS)) {
    const dir = path.join(__dirname, '..', 'lessons', folder);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.pdf'))) {
      const buf = fs.readFileSync(path.join(dir, file));
      const title = file.replace(/\.pdf$/i, '').replace(/-/g, ' ');
      const moduleMatch = file.match(/^(M\d+)/i);
      const r = await fetch(BASE + '/api/documents', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ title, branch, module: moduleMatch?.[1] || null,
          description: 'Cours OFPPT · ISTAG-YM', fileName: file, mimeType: 'application/pdf',
          dataBase64: buf.toString('base64') }) });
      console.log(file, r.ok ? 'OK' : 'ÉCHEC ' + r.status);
      if (r.ok) count++;
    }
  }
  console.log(count, 'document(s) importé(s)');
})();
