'use strict';
/* Importe les 25 cours OFPPT catalogués dans lessons/INDEX.md vers la
 * bibliothèque (data/db.json + uploads/), en téléchargeant chaque PDF
 * depuis son URL source s'il n'est pas déjà présent dans lessons/.
 * Usage (une seule commande, serveur arrêté de préférence) :
 *   node scripts/import-lessons.js
 * Idempotent : un cours déjà présent (même nom de fichier) est ignoré. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { extractPdfText } = require('../lib/pdf');

const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'data', 'db.json');
const UPLOADS = path.join(ROOT, 'uploads');
const BRANCH_BY_FOLDER = {
  'systemes-reseaux': 'reseaux', infographie: 'infographie', gestion: 'gestion',
  'intelligence-artificielle': 'ia', devdigital: 'devdigital'
};

function parseIndex() {
  const md = fs.readFileSync(path.join(ROOT, 'lessons', 'INDEX.md'), 'utf8');
  const rows = [];
  for (const line of md.split('\n')) {
    if (!line.startsWith('|') || line.includes('---') || line.includes('| Titre |')) continue;
    const cells = line.split('|').map(c => c.trim());
    // | Titre | Filière | Module | Fichier | Taille | Source |
    const [, title, , module, fileCell, , source] = cells;
    const file = (fileCell || '').replace(/`/g, '');
    if (!title || !file.endsWith('.pdf') || !/^https?:\/\//.test(source || '')) continue;
    const branch = BRANCH_BY_FOLDER[file.split('/')[0]];
    if (branch) rows.push({ title, module: module && module !== '—' ? module : null, file, source, branch });
  }
  return rows;
}

async function download(url) {
  const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.subarray(0, 4).equals(Buffer.from('%PDF'))) throw new Error('réponse non-PDF');
  return buf;
}

(async () => {
  fs.mkdirSync(UPLOADS, { recursive: true });
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  let db = { users: [], documents: [], sessions: {}, nextUserId: 1, nextDocId: 1 };
  try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch { /* base neuve */ }
  const lessons = parseIndex();
  console.log(lessons.length, 'cours catalogués dans lessons/INDEX.md');
  let imported = 0, skipped = 0, failed = 0;
  for (const lesson of lessons) {
    const fileName = path.basename(lesson.file);
    if (db.documents.some(d => d.fileName === fileName)) { console.log('= déjà présent :', fileName); skipped++; continue; }
    try {
      const localPath = path.join(ROOT, 'lessons', lesson.file);
      let buf;
      if (fs.existsSync(localPath)) buf = fs.readFileSync(localPath);
      else {
        console.log('↓ téléchargement :', lesson.title);
        buf = await download(lesson.source);
        fs.mkdirSync(path.dirname(localPath), { recursive: true });
        fs.writeFileSync(localPath, buf);
      }
      const stored = Date.now() + '-' + crypto.randomBytes(6).toString('hex') + '.pdf';
      fs.writeFileSync(path.join(UPLOADS, stored), buf);
      db.documents.push({
        id: db.nextDocId++, title: lesson.title, branch: lesson.branch, module: lesson.module,
        description: 'Cours OFPPT · ISTAG-YM', fileName, mimeType: 'application/pdf',
        sizeBytes: buf.length, authorId: null, authorName: 'Administration', authorRole: 'admin',
        downloads: 0, createdAt: new Date().toISOString(), file: stored,
        text: extractPdfText(buf)
      });
      fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); // sauvegarde après chaque cours
      console.log('✓ importé :', lesson.title, `(${(buf.length / 1048576).toFixed(1)} Mo)`);
      imported++;
    } catch (e) { console.error('✗ échec :', lesson.title, '-', e.message); failed++; }
  }
  console.log(`Terminé : ${imported} importé(s), ${skipped} déjà présent(s), ${failed} échec(s). Bibliothèque : ${db.documents.length} document(s).`);
  console.log('Lancez (ou relancez) le serveur : node server.js');
  if (failed) process.exitCode = 1;
})();
