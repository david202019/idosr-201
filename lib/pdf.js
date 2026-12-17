'use strict';
// Extracteur de texte PDF minimal, sans dépendance : décompresse les flux
// FlateDecode et lit les opérateurs de texte Tj / TJ / ' / ".
// Suffisant pour alimenter l'assistant à partir des cours publiés.
const zlib = require('zlib');

function decodePdfString(s) {
  return s.replace(/\\(n|r|t|b|f|\(|\)|\\)/g, (m, c) =>
    ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[c]))
    .replace(/\\([0-7]{1,3})/g, (m, o) => String.fromCharCode(parseInt(o, 8)));
}
function decodeHex(h) {
  h = h.replace(/\s+/g, ''); if (h.length % 2) h += '0';
  const buf = Buffer.from(h, 'hex');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = ''; for (let i = 2; i + 1 < buf.length; i += 2) out += String.fromCharCode(buf.readUInt16BE(i));
    return out;
  }
  return buf.toString('latin1');
}
function textFromContent(content) {
  const parts = [];
  const re = /\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")|\[(?:[^\]]|\](?!\s*TJ))*\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj|\bT\*|\bTd\b|\bTD\b/g;
  let m;
  while ((m = re.exec(content))) {
    const tok = m[0];
    if (/^(T\*|Td|TD)$/.test(tok)) { parts.push('\n'); continue; }
    if (m[1]) { parts.push(decodeHex(m[1])); continue; }
    if (tok.startsWith('[')) {
      const inner = tok.slice(1, tok.lastIndexOf(']'));
      const sre = /\((?:\\.|[^\\()])*\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g; let sm, line = '';
      while ((sm = sre.exec(inner))) {
        if (sm[1]) line += decodeHex(sm[1]);
        else if (sm[2] !== undefined) { if (parseFloat(sm[2]) < -120) line += ' '; }
        else line += decodePdfString(sm[0].slice(1, -1));
      }
      parts.push(line);
    } else {
      parts.push(decodePdfString(tok.slice(1, tok.lastIndexOf(')'))));
    }
  }
  return parts.join(' ');
}
function extractPdfText(buffer, maxChars = 120000) {
  try {
    const latin = buffer.toString('latin1');
    let out = '';
    const re = /stream\r?\n/g; let m;
    while ((m = re.exec(latin)) && out.length < maxChars) {
      const start = m.index + m[0].length;
      const end = latin.indexOf('endstream', start);
      if (end < 0) break;
      re.lastIndex = end + 9;
      // Sauter les flux d'images (énormes, aucun texte) : extraction rapide
      // même sur un PDF de 20+ Mo, indispensable en serverless.
      const dict = latin.slice(Math.max(0, m.index - 600), m.index);
      if (/\/Subtype\s*\/Image|\/DCTDecode|\/JPXDecode|\/CCITTFaxDecode|\/JBIG2Decode/.test(dict)) continue;
      const raw = buffer.subarray(start, end);
      if (raw.length > 3 * 1024 * 1024) continue;
      let content = null;
      try { content = zlib.inflateSync(raw, { maxOutputLength: 4 * 1024 * 1024 }).toString('latin1'); }
      catch { try { content = zlib.inflateRawSync(raw, { maxOutputLength: 4 * 1024 * 1024 }).toString('latin1'); }
        catch { const plain = raw.toString('latin1'); if (/(Tj|TJ)/.test(plain)) content = plain; } }
      if (content && /(Tj|TJ|BT)/.test(content)) out += textFromContent(content) + '\n';
    }
    // Nettoyer les caractères de contrôle / glyphes non mappés des polices.
    out = out.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, ' ');
    return out.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, maxChars);
  } catch { return ''; }
}
module.exports = { extractPdfText };
