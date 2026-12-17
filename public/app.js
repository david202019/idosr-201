'use strict';
const $ = s => document.querySelector(s);
const I18N = {
  fr: { logout:'Déconnexion', loginTitle:'Connexion', loginHint:'Entrez votre nom complet, et votre CIN comme mot de passe.', fullName:'Nom complet', password:'Mot de passe (CIN)', enter:'Entrer', forgot:'Mot de passe oublié ?', name:'Nom', back:'Retour', forgotHint:"Entrez votre CIN et le téléphone marocain ou l'e-mail lié à votre compte.", contact:'Téléphone ou e-mail lié', newPassword:'Nouveau mot de passe', reset:'Réinitialiser', library:'Bibliothèque', assistant:'Assistant', publish:'Publier', accounts:'Comptes & CIN', myAccount:'Mon compte', search:'Rechercher un cours, un module…', allBranches:'Toutes les filières', ask:'Posez une question sur vos cours…', send:'Envoyer', title:'Titre', branch:'Filière', file:'Fichier (PDF, présentation, document, photo — 25 Mo max)', addAccount:'Ajouter un compte', role:'Rôle', add:'Ajouter', accountHint:"Liez un téléphone marocain ou un e-mail personnel pour pouvoir changer votre mot de passe via « Mot de passe oublié ? ».", phone:'Téléphone (Maroc)', save:'Enregistrer', by:'Projet réalisé par', read:'Lire', download:'Télécharger', del:'Supprimer', clearChat:'Effacer la discussion', confirmClear:'Effacer toute votre discussion avec l\'assistant ?', showPassword:'Afficher le mot de passe', hidePassword:'Masquer le mot de passe', hello:'Bonjour ! Posez-moi une question sur les cours publiés, demandez un résumé, ou joignez une image / un PDF.' },
  ar: { logout:'تسجيل الخروج', loginTitle:'تسجيل الدخول', loginHint:'دخل الاسم الكامل ديالك، وCIN ديالك ككلمة سر.', fullName:'الاسم الكامل', password:'كلمة السر (CIN)', enter:'دخول', forgot:'نسيت كلمة السر؟', name:'الاسم', back:'رجوع', forgotHint:'دخل CIN ورقم الهاتف المغربي أو الإيميل المرتبط بحسابك.', contact:'الهاتف أو الإيميل المرتبط', newPassword:'كلمة سر جديدة', reset:'إعادة تعيين', library:'المكتبة', assistant:'المساعد', publish:'نشر', accounts:'الحسابات وCIN', myAccount:'حسابي', search:'قلب على درس أو موديل…', allBranches:'كل الشعب', ask:'سول على الدروس ديالك…', send:'إرسال', title:'العنوان', branch:'الشعبة', file:'الملف (PDF، عرض، وثيقة، صورة — 25Mo كحد أقصى)', addAccount:'إضافة حساب', role:'الدور', add:'إضافة', accountHint:'ربط رقم هاتف مغربي أو إيميل شخصي باش تقدر تبدل كلمة السر من «نسيت كلمة السر؟».', phone:'الهاتف (المغرب)', save:'حفظ', by:'مشروع من إنجاز', read:'قراءة', download:'تحميل', del:'حذف', clearChat:'مسح الشات', confirmClear:'تمسح الشات ديالك كامل مع المساعد؟', showPassword:'إظهار كلمة السر', hidePassword:'إخفاء كلمة السر', hello:'سلام! سولني على الدروس المنشورة، طلب تلخيص، أو صيفط صورة / PDF.' },
  en: { logout:'Log out', loginTitle:'Log in', loginHint:'Enter your full name, and your CIN as password.', fullName:'Full name', password:'Password (CIN)', enter:'Enter', forgot:'Forgot password?', name:'Name', back:'Back', forgotHint:'Enter your CIN and the Moroccan phone or e-mail linked to your account.', contact:'Linked phone or e-mail', newPassword:'New password', reset:'Reset', library:'Library', assistant:'Assistant', publish:'Publish', accounts:'Accounts & CIN', myAccount:'My account', search:'Search a course, a module…', allBranches:'All branches', ask:'Ask a question about your courses…', send:'Send', title:'Title', branch:'Branch', file:'File (PDF, presentation, document, photo — 25 MB max)', addAccount:'Add an account', role:'Role', add:'Add', accountHint:'Link a Moroccan phone or personal e-mail so you can change your password via “Forgot password?”.', phone:'Phone (Morocco)', save:'Save', by:'Project by', read:'Read', download:'Download', del:'Delete', clearChat:'Clear chat', confirmClear:'Clear your whole chat with the assistant?', showPassword:'Show password', hidePassword:'Hide password', hello:'Hello! Ask me about the published courses, request a summary, or attach an image / PDF.' }
};
let lang = localStorage.getItem('idosr-lang') || 'fr';
let token = localStorage.getItem('idosr-token') || '';
let me = null, documents = [];
const BRANCH_LABEL = { reseaux:'Systèmes et Réseaux', infographie:'Infographie', gestion:'Gestion', ia:'Intelligence Artificielle', devdigital:'Développement Digital', administration:'Administration' };

function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  $('#lang').value = lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { const k = el.dataset.i18n; if (I18N[lang][k]) el.textContent = I18N[lang][k]; });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { const k = el.dataset.i18nPh; if (I18N[lang][k]) el.placeholder = I18N[lang][k]; });
  updatePasswordToggles();
  renderDocuments();
}
$('#lang').onchange = e => { lang = e.target.value; localStorage.setItem('idosr-lang', lang); applyLang(); };
const themeBtn = $('#theme');
function applyTheme(t) { document.documentElement.dataset.theme = t; themeBtn.textContent = t === 'dark' ? '☀️' : '🌙'; localStorage.setItem('idosr-theme', t); }
applyTheme(localStorage.getItem('idosr-theme') || 'dark');
themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

// Bouton œil : afficher / masquer le mot de passe (connexion, mot de passe
// oublié, changement dans Mon compte). Libellé accessible selon la langue.
function updatePasswordToggles() {
  document.querySelectorAll('.toggle-password').forEach(btn => {
    const input = document.getElementById(btn.dataset.target);
    if (!input) return;
    const visible = input.type === 'text';
    const label = I18N[lang][visible ? 'hidePassword' : 'showPassword'];
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-pressed', String(visible));
    const eye = btn.querySelector('.icon-eye');
    const eyeOff = btn.querySelector('.icon-eye-off');
    if (eye) eye.hidden = visible;
    if (eyeOff) eyeOff.hidden = !visible;
  });
}
document.querySelectorAll('.toggle-password').forEach(btn => {
  btn.onclick = () => {
    const input = document.getElementById(btn.dataset.target);
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
    updatePasswordToggles();
    input.focus();
  };
});

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
function show(id) {
  ['screen-login', 'screen-forgot', 'screen-app'].forEach(s => $('#' + s).classList.toggle('hidden', s !== id));
  $('#logout').classList.toggle('hidden', id !== 'screen-app');
}
document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => show('screen-login'));
$('#show-forgot').onclick = () => show('screen-forgot');

async function enterApp(user) {
  me = user;
  $('#who').textContent = `${user.name} · ${user.role} · CIN ${user.cin}`;
  // Interface selon le rôle : stagiaire = Bibliothèque/Assistant/Mon compte ;
  // formateur = + Publier ; administrateur = tout (dont Comptes & CIN).
  const canPub = ['admin', 'formateur', 'administration'].includes(user.role);
  $('#tab-publish').classList.toggle('hidden', !canPub);
  $('#tab-admin').classList.toggle('hidden', user.role !== 'admin');
  const seeAdminSection = ['admin', 'administration'].includes(user.role);
  $('#filter-administration').classList.toggle('hidden', !seeAdminSection);
  $('#pub-administration').classList.toggle('hidden', !seeAdminSection);
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x.dataset.tab === 'library'));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('hidden', t.id !== 'tab-library'));
  $('#acc-phone').value = user.phone || ''; $('#acc-email').value = user.email || '';
  show('screen-app');
  await loadDocuments();
  if (user.role === 'admin') loadUsers();
  await loadChat();
}
$('#login-form').onsubmit = async e => {
  e.preventDefault(); $('#login-error').textContent = '';
  try {
    const j = await api('/api/login', { method: 'POST', body: JSON.stringify({ name: $('#login-name').value, password: $('#login-password').value }) });
    token = j.token; localStorage.setItem('idosr-token', token); enterApp(j.user);
  } catch (err) { $('#login-error').textContent = err.message; }
};
$('#forgot-form').onsubmit = async e => {
  e.preventDefault();
  try {
    await api('/api/forgot-password', { method: 'POST', body: JSON.stringify({ cin: $('#forgot-cin').value, contact: $('#forgot-contact').value, newPassword: $('#forgot-password').value }) });
    $('#forgot-msg').style.color = '#4ade80'; $('#forgot-msg').textContent = 'OK'; show('screen-login');
  } catch (err) { $('#forgot-msg').textContent = err.message; }
};
$('#logout').onclick = async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); token = ''; me = null; localStorage.removeItem('idosr-token'); $('#chat').innerHTML = ''; show('screen-login'); };

document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('hidden', t.id !== 'tab-' + b.dataset.tab));
});

async function loadDocuments() { documents = (await api('/api/documents')).documents; renderDocuments(); }
function renderDocuments() {
  const q = ($('#search').value || '').toLowerCase(), branch = $('#branch-filter').value;
  const list = documents.filter(d => (!branch || d.branch === branch) &&
    (!q || (d.title + ' ' + (d.module || '') + ' ' + d.description).toLowerCase().includes(q)));
  $('#documents').innerHTML = list.map(d => `
    <article class="doc">
      <span class="badge">${BRANCH_LABEL[d.branch] || d.branch}${d.module ? ' · ' + d.module : ''}</span>
      <h3>${escapeHtml(d.title)}</h3>
      <p class="muted">${escapeHtml(d.description || '')}</p>
      <small class="muted">${escapeHtml(d.authorName)} · ${(d.sizeBytes / 1048576).toFixed(1)} Mo · ⬇ ${d.downloads}</small>
      <div class="actions">
        <button data-read="${d.id}">${I18N[lang].read}</button>
        <button data-dl="${d.id}">${I18N[lang].download}</button>
        ${(me && (me.role === 'admin' || me.id === d.authorId)) ? `<button data-del="${d.id}">${I18N[lang].del}</button>` : ''}
      </div>
    </article>`).join('') || '<p class="muted">—</p>';
  document.querySelectorAll('[data-read]').forEach(b => b.onclick = () => {
    const d = documents.find(x => x.id == b.dataset.read);
    $('#reader-title').textContent = d.title;
    $('#reader-frame').src = `/api/documents/${d.id}/file?token=${encodeURIComponent(token)}`;
    $('#reader').classList.remove('hidden'); $('#documents').classList.add('hidden');
  });
  document.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => {
    window.open(`/api/documents/${b.dataset.dl}/file?download=1&token=${encodeURIComponent(token)}`, '_blank');
    setTimeout(loadDocuments, 800);
  });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    await api('/api/documents/' + b.dataset.del, { method: 'DELETE' }); loadDocuments();
  });
}
$('#reader-back').onclick = () => { $('#reader').classList.add('hidden'); $('#documents').classList.remove('hidden'); $('#reader-frame').src = ''; };
$('#search').oninput = renderDocuments; $('#branch-filter').onchange = renderDocuments;
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject; r.readAsDataURL(file);
  });
}
$('#publish-form').onsubmit = async e => {
  e.preventDefault(); $('#pub-msg').textContent = '…';
  try {
    const f = $('#pub-file').files[0];
    await api('/api/documents', { method: 'POST', body: JSON.stringify({
      title: $('#pub-title').value, branch: $('#pub-branch').value, module: $('#pub-module').value,
      description: $('#pub-desc').value, fileName: f.name, mimeType: f.type, dataBase64: await fileToBase64(f) }) });
    $('#pub-msg').style.color = '#4ade80'; $('#pub-msg').textContent = 'OK'; e.target.reset(); loadDocuments();
  } catch (err) { $('#pub-msg').textContent = err.message; }
};

async function loadUsers() {
  const { users } = await api('/api/users');
  $('#users').innerHTML = users.map(u => `
    <article class="doc"><span class="badge">${u.role}</span><h3>${escapeHtml(u.name)}</h3>
    <small class="muted">CIN ${escapeHtml(u.cin)}</small>
    <div class="actions"><button data-reset="${u.id}">Reset CIN</button>
    ${u.id !== me.id ? `<button data-udel="${u.id}">${I18N[lang].del}</button>` : ''}</div></article>`).join('');
  document.querySelectorAll('[data-reset]').forEach(b => b.onclick = async () => { await api(`/api/users/${b.dataset.reset}/reset-password`, { method: 'POST' }); alert('OK'); });
  document.querySelectorAll('[data-udel]').forEach(b => b.onclick = async () => { await api('/api/users/' + b.dataset.udel, { method: 'DELETE' }); loadUsers(); });
}
$('#user-form').onsubmit = async e => {
  e.preventDefault();
  try {
    await api('/api/users', { method: 'POST', body: JSON.stringify({ name: $('#user-name').value, cin: $('#user-cin').value, role: $('#user-role').value }) });
    e.target.reset(); $('#user-msg').textContent = ''; loadUsers();
  } catch (err) { $('#user-msg').textContent = err.message; }
};
$('#account-form').onsubmit = async e => {
  e.preventDefault();
  try {
    const j = await api('/api/my-contact', { method: 'POST', body: JSON.stringify({
      phone: $('#acc-phone').value, email: $('#acc-email').value, newPassword: $('#acc-password').value || undefined }) });
    me = j.user; $('#acc-password').value = ''; $('#acc-msg').style.color = '#4ade80'; $('#acc-msg').textContent = 'OK';
  } catch (err) { $('#acc-msg').textContent = err.message; }
};

function addBubble(who, text, sources) {
  const div = document.createElement('div');
  div.className = 'bubble ' + who; div.textContent = text;
  if (sources?.length) {
    const s = document.createElement('div'); s.className = 'src';
    s.textContent = '📄 ' + sources.map(x => x.title).join(' · ');
    sources.forEach(x => {
      const b = document.createElement('button'); b.textContent = I18N[lang].read;
      b.onclick = () => {
        document.querySelector('[data-tab="library"]').click();
        $('#reader-title').textContent = x.title;
        $('#reader-frame').src = `/api/documents/${x.id}/file?token=${encodeURIComponent(token)}`;
        $('#reader').classList.remove('hidden'); $('#documents').classList.add('hidden');
      };
      s.appendChild(b);
    });
    div.appendChild(s);
  }
  $('#chat').appendChild(div); div.scrollIntoView({ behavior: 'smooth' });
}
// Discussion privée par compte : chargée depuis le serveur pour l'utilisateur
// connecté uniquement ; un autre compte ne voit jamais ce chat.
async function loadChat() {
  $('#chat').innerHTML = '';
  try {
    const { messages } = await api('/api/chat');
    if (!messages.length) return addBubble('bot', I18N[lang].hello);
    messages.forEach(m => addBubble(m.role === 'user' ? 'user' : 'bot', m.text, m.sources));
  } catch { addBubble('bot', I18N[lang].hello); }
}
const chatMenu = $('#chat-menu');
$('#chat-menu-btn').onclick = e => {
  e.stopPropagation();
  const open = chatMenu.classList.toggle('hidden') === false;
  $('#chat-menu-btn').setAttribute('aria-expanded', open);
};
document.addEventListener('click', e => { if (!chatMenu.contains(e.target)) chatMenu.classList.add('hidden'); });
$('#clear-chat').onclick = async () => {
  chatMenu.classList.add('hidden');
  if (!confirm(I18N[lang].confirmClear)) return;
  await api('/api/chat', { method: 'DELETE' }).catch(() => {});
  $('#chat').innerHTML = ''; addBubble('bot', I18N[lang].hello);
};
$('#chat-file').onchange = e => { $('#chat-file-name').textContent = e.target.files[0]?.name || ''; };
$('#chat-form').onsubmit = async e => {
  e.preventDefault();
  const q = $('#chat-input').value.trim(), f = $('#chat-file').files[0];
  if (!q && !f) return;
  addBubble('user', q || ('📎 ' + f.name));
  $('#chat-input').value = '';
  try {
    const body = { question: q };
    if (f) body.attachment = { fileName: f.name, mimeType: f.type, dataBase64: await fileToBase64(f) };
    const j = await api('/api/assistant', { method: 'POST', body: JSON.stringify(body) });
    addBubble('bot', j.answer, j.sources);
  } catch (err) { addBubble('bot', '⚠ ' + err.message); }
  $('#chat-file').value = ''; $('#chat-file-name').textContent = '';
};

(async () => {
  applyLang();
  if (token) {
    const j = await api('/api/me').catch(() => ({}));
    if (j.user) return enterApp(j.user);
  }
  show('screen-login');
})();
