import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import * as CFG from './config.js';
const { SUPABASE_URL, SUPABASE_ANON_KEY } = CFG;
// Si LOGIN_URL est défini (site TalentFlux), la connexion se fait sur l'admin, pas ici.
const LOGIN_URL = CFG.LOGIN_URL || null;

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const okUrl = (u) => (/^https:\/\//.test(u || '') ? u : '');
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => fmt(new Date());
const toD = (s) => { const [a, b, c] = String(s).slice(0, 10).split('-').map(Number); return new Date(a, b - 1, c); };
const age = (s) => (s ? Math.round((toD(today()) - toD(s)) / 864e5) : null);
const addDays = (s, n) => { const d = toD(s); d.setDate(d.getDate() + n); return fmt(d); };
const frD = (s) => (s ? toD(s).toLocaleDateString('fr-CH', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const hash = (s) => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };

const VERT = [['IT', /develop|developp|logiciel|software|devops|\bdata\b|cloud|informati|cyber|java|python|full.?stack|\bai\b|\bia\b|dynamics|php|symfony|c\+\+/], ['Ingénierie', /ingenieur|engineer|methodes|\bcvc\b|electri|mecani|automati/], ['Finance', /comptab|financ|fiduci|controll|audit|tresor|accountant|fiscal|structured product/], ['Paysagisme', /paysag|jardin|horticul|arbor/], ['Juridique', /jurid|juriste|avocat|legal|notai|compliance/], ['BTP', /chantier|construction|batiment|macon|charpent|sanitaire|chauffage|facade|genie civil|conducteur de travaux|site manager/], ['Immobilier', /immobil|gerance|gerant|regie|courtier|property/], ['Commercial', /commercial|vente|sales|business develop|representant/], ['Jeunes diplômés', /stagiaire|\bstage\b|junior|apprenti|graduate|trainee|jeune diplome/]];
const verts = (t) => { const n = norm(t); return VERT.filter((v) => v[1].test(n)).map((v) => v[0]); };
const canton = (j) => j.canton || (String(j.location || '').match(/,\s*([A-Z]{2})\s*$/) || [])[1] || '';
const DEF_AG = ['adecco', 'manpower', 'randstad', 'flexsis', 'proman', 'academic work', 'kelly services', 'interiman', 'hays', 'michael page', 'page personnel', 'robert walters', 'robert half', 'spring professional', 'das team', 'selected', 'carbon60', 'gi group', 'synergie', 'experis', 'careerplus', 'valjob', 'people search', 'proemploi', 'ok job', 'unique', 'persona service'];
const ST = { '': 'Nouveau', contacte: 'Contacté', cold: 'Cold · pas intéressé', warm: 'Warm · ça dépend', hot: 'Hot · partenaire' };
const SIG = 'Noura Schärer\nTalentFlux · recrutement et chasse de têtes en Suisse romande\n078 637 25 53 · talentflux.ch';

const S = { jobs: new Map(), cos: new Map(), searches: new Map(), cvs: new Map(), settings: null, run: null };
const F = { q: '', src: '', can: '', vert: '', age: '', st: '', ag: true, limit: 120 };
let cvSel = null;

/* ---------- navigation ---------- */
const VIEWS = ['annonces', 'entreprises', 'candidats', 'recherches'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'annonces';
  VIEWS.forEach((x) => $('#v-' + x).classList.toggle('hide', x !== v));
  document.querySelectorAll('nav a').forEach((a) => { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
addEventListener('hashchange', route); route();

/* ---------- helpers ---------- */
const agencies = () => (S.settings?.agencies || DEF_AG).map(norm).filter(Boolean);
const isAg = (n) => { const k = norm(n); return agencies().some((a) => k === a || k.startsWith(a) || k.includes(' ' + a)); };
const co = (k) => S.cos.get(k) || {};
function groups() {
  const m = new Map();
  for (const j of S.jobs.values()) {
    const k = norm(j.title).replace(/[^a-z0-9]+/g, ' ').trim() + '|' + j.company_key;
    let g = m.get(k);
    if (!g) { g = { ...j, srcs: new Set(), urls: [] }; m.set(k, g); }
    g.srcs.add(j.source); g.urls.push([j.source, j.url]);
    if (j.posted_at && (!g.posted_at || j.posted_at < g.posted_at)) g.posted_at = j.posted_at;
    if (j.first_seen && (!g.first_seen || j.first_seen < g.first_seen)) g.first_seen = j.first_seen;
    if (j.hidden) g.hidden = true;
  }
  return [...m.values()];
}
// Règle cold : une entreprise cold reste masquée, sauf pour une annonce ouverte depuis 3 semaines ou plus.
function visible(g) { if (g.hidden) return false; if (co(g.company_key).status === 'cold' && !(age(g.posted_at) >= 21)) return false; return true; }
const isNew = (g) => age(g.first_seen) != null && age(g.first_seen) <= 7;
const isOld = (g) => age(g.posted_at) != null && age(g.posted_at) >= 21;

/* ---------- annonces ---------- */
function filtered() {
  const q = norm(F.q);
  return groups().filter((g) => {
    if (!visible(g)) return false;
    if (F.ag && isAg(g.company)) return false;
    if (F.src && !g.srcs.has(F.src)) return false;
    if (F.can && canton(g) !== F.can) return false;
    if (F.vert && !verts(g.title).includes(F.vert)) return false;
    if (F.age === 'new' && !isNew(g)) return false;
    if (F.age === 'old' && !isOld(g)) return false;
    const st = co(g.company_key).status || '';
    if (F.st === 'none' && st) return false;
    if (F.st === 'relance' && st !== 'cold') return false;
    if (F.st && !['none', 'relance'].includes(F.st) && st !== F.st) return false;
    if (q && !norm(g.title + ' ' + g.company + ' ' + g.location).includes(q)) return false;
    return true;
  }).sort((a, b) => (b.first_seen || '').localeCompare(a.first_seen || '') || (b.posted_at || '').localeCompare(a.posted_at || ''));
}
const stSel = (k) => { const s = co(k).status || ''; return `<select data-st="${esc(k)}" aria-label="Statut de l'entreprise">${Object.entries(ST).map(([v, l]) => `<option value="${v}"${v === s ? ' selected' : ''}>${l}</option>`).join('')}</select>`; };
function jobRow(g) {
  const a = age(g.posted_at), st = co(g.company_key).status || '';
  const links = g.urls.map(([s, u]) => (okUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(s)}</a>` : esc(s))).join(' · ');
  const u0 = okUrl(g.urls[0][1]);
  return `<article class="job"><div><h3>${u0 ? `<a href="${esc(u0)}" target="_blank" rel="noopener">${esc(g.title)}</a>` : esc(g.title)}</h3>
<div class="meta"><button class="co" data-co="${esc(g.company_key)}">${esc(g.company)}</button><span>${esc(g.location || '')}</span><span>${g.posted_at ? 'publiée le ' + frD(g.posted_at) + (a != null ? ' · ' + a + ' j' : '') : ''}</span><span>${links}</span></div>
<div class="chips">${isNew(g) ? '<span class="chip new">Nouvelle</span>' : ''}${isOld(g) ? `<span class="chip old">Ouverte depuis ${Math.floor(a / 7)} sem.</span>` : ''}${st === 'cold' ? '<span class="chip relance">Cold à relancer : poste toujours ouvert</span>' : ''}${st && st !== 'cold' ? `<span class="chip st st-${st}">${esc(ST[st])}</span>` : ''}${verts(g.title).map((v) => `<span class="chip">${esc(v)}</span>`).join('')}${g.job_type && g.job_type !== 'N/A' ? `<span class="chip">${esc(g.job_type)}</span>` : ''}${isAg(g.company) ? '<span class="chip">Agence</span>' : ''}</div></div>
<div class="acts">${stSel(g.company_key)}<button data-pitch="${esc(g.company_key)}">E-mail</button><button data-hide="${esc(g.id)}" aria-label="Masquer cette annonce">Masquer</button></div></article>`;
}
function renderJobs() {
  const list = filtered();
  $('#fcount').textContent = list.length + ' annonce' + (list.length > 1 ? 's' : '');
  $('#jobs').innerHTML = list.length ? list.slice(0, F.limit).map(jobRow).join('') : '<p class="empty">Aucune annonce ne correspond. Lancez une recherche par titre ci-dessus.</p>';
  $('#moreB').classList.toggle('hide', list.length <= F.limit);
}
function fillSelects() {
  const cans = [...new Set(groups().map(canton).filter(Boolean))].sort(), cur = $('#fcan').value;
  $('#fcan').innerHTML = '<option value="">Tous cantons</option>' + cans.map((c) => `<option${c === cur ? ' selected' : ''}>${c}</option>`).join('');
  const cv = $('#fvert').value;
  $('#fvert').innerHTML = '<option value="">Toutes verticales</option>' + VERT.map((v) => `<option${v[0] === cv ? ' selected' : ''}>${v[0]}</option>`).join('');
}

/* ---------- entreprises ---------- */
function coStats() {
  const m = new Map();
  for (const g of groups()) {
    if (g.hidden) continue;
    let s = m.get(g.company_key);
    if (!s) { s = { key: g.company_key, name: g.company, n: 0, old: 0, newN: 0, offers: [] }; m.set(g.company_key, s); }
    s.n++; s.offers.push(g);
    if ((age(g.posted_at) || 0) >= 21) s.old++;
    if (isNew(g)) s.newN++;
  }
  for (const [k, c] of S.cos) if (!m.has(k)) m.set(k, { key: k, name: c.name || k, n: 0, old: 0, newN: 0, offers: [] });
  return [...m.values()].map((s) => { const st = co(s.key).status || ''; s.st = st; s.score = Math.min(100, s.n * 14 + s.old * 16 + s.newN * 8 + (st === 'hot' ? 30 : st === 'warm' ? 15 : 0)); return s; });
}
function renderCos() {
  const q = norm($('#cq').value), f = $('#cst').value, all = coStats().filter((s) => !isAg(s.name)), t = today();
  const due = all.filter((s) => { const c = co(s.key); return c.next_follow && c.next_follow <= t && s.st !== 'cold'; }).sort((a, b) => co(a.key).next_follow.localeCompare(co(b.key).next_follow));
  $('#todo').innerHTML = `<h2>À relancer aujourd'hui</h2>` + (due.length ? `<ul>${due.map((s) => `<li><button class="co" data-co="${esc(s.key)}">${esc(s.name)}</button> <span class="small muted">prévu le ${frD(co(s.key).next_follow)}${co(s.key).contact ? ' · ' + esc(co(s.key).contact) : ''}</span></li>`).join('')}</ul>` : '<p class="muted" style="margin:0">Rien de prévu. Fixez une date de relance dans la fiche d\'une entreprise.</p>');
  const rows = all.filter((s) => s.st !== 'cold' && (!f || (f === 'none' ? !s.st : s.st === f)) && (!q || norm(s.name).includes(q))).sort((a, b) => b.score - a.score).slice(0, 300);
  $('#ctab tbody').innerHTML = rows.map((s) => `<tr><td><button class="co" data-co="${esc(s.key)}">${esc(s.name)}</button></td><td><div class="score"><i style="width:${Math.max(4, s.score * 0.8)}px"></i><span class="small">${s.score}</span></div></td><td>${s.n}${s.old ? ` <span class="small st-warm">(${s.old} de 3 sem.+)</span>` : ''}</td><td><span class="st st-${s.st}">${esc(ST[s.st])}</span></td><td>${co(s.key).next_follow ? frD(co(s.key).next_follow) : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Aucune entreprise.</td></tr>';
  const cold = all.filter((s) => s.st === 'cold');
  $('#coldS').textContent = 'Entreprises cold (' + cold.length + ')';
  $('#coldList').innerHTML = cold.map((s) => `<div class="srow"><button class="co" data-co="${esc(s.key)}">${esc(s.name)}</button><span class="small muted">${s.old ? s.old + ' annonce(s) de 3 sem.+ : visible dans les annonces' : 'masquée'}</span></div>`).join('');
}

function kpis() {
  const gs = groups().filter((g) => visible(g) && !isAg(g.company));
  $('#k1').textContent = gs.length; $('#k2').textContent = gs.filter(isNew).length; $('#k3').textContent = gs.filter(isOld).length;
  const t = today(); $('#k4').textContent = [...S.cos.values()].filter((c) => c.next_follow && c.next_follow <= t && c.status !== 'cold').length;
  const r = S.run;
  $('#runline').textContent = r ? `Dernière mise à jour automatique : ${frD(r.ran_at.slice(0, 10))}${r.added != null ? ' · ' + r.added + ' nouvelles annonces' : ''}` : `${S.jobs.size} annonces enregistrées · mise à jour automatique chaque matin`;
}
function renderAll() { fillSelects(); renderJobs(); renderCos(); kpis(); renderSearches(); renderCvList(); }

/* ---------- écritures ---------- */
function toast(m) { $('#lmsg').textContent = m; }
async function saveCo(k, patch, histTxt) {
  const cur = { ...co(k) }, g = groups().find((x) => x.company_key === k);
  const data = { key: k, name: cur.name || g?.company || k, status: cur.status || '', contact: cur.contact || null, email: cur.email || null, phone: cur.phone || null, kind: cur.kind || 'etablie', next_follow: cur.next_follow || null, notes: cur.notes || null, hist: cur.hist || [], ...patch, updated_at: new Date().toISOString() };
  if (data.next_follow === '') data.next_follow = null;
  if (histTxt) data.hist = [{ d: today(), t: histTxt }, ...(cur.hist || [])].slice(0, 60);
  S.cos.set(k, data); renderAll();
  const { error } = await sb.from('radar_companies').upsert(data);
  if (error) toast('Enregistrement impossible : ' + error.message);
}
async function setStatus(k, st) {
  const patch = { status: st };
  if (st === 'contacte' && !co(k).next_follow) patch.next_follow = addDays(today(), 7);
  if (st === 'cold') patch.next_follow = null;
  await saveCo(k, patch, 'Statut : ' + ST[st]);
}

/* ---------- fiche entreprise ---------- */
function openDr(html) { $('#dr').innerHTML = html; $('#ov').classList.remove('hide'); $('#dr').querySelector('button,input,select')?.focus(); }
function closeDr() { $('#ov').classList.add('hide'); $('#dr').innerHTML = ''; }
function openCo(k) {
  const c = co(k), s = coStats().find((x) => x.key === k) || { name: c.name || k, offers: [] }, st = c.status || '';
  openDr(`<button class="x" data-close>Fermer</button><h2 id="drT">${esc(c.name || s.name)}</h2>
<p class="muted small">${s.offers.length} annonce(s) suivie(s)${isAg(s.name) ? ' · agence de placement' : ''}</p>
<div class="stb">${Object.entries(ST).map(([v, l]) => `<button data-setst="${v}" aria-pressed="${v === st}" class="${v ? 'st-' + v : ''}">${esc(l.split(' · ')[0])}</button>`).join('')}</div>
<form id="coF"><label>Contact (nom, fonction)<input name="contact" value="${esc(c.contact || '')}"></label>
<label>E-mail<input name="email" type="email" value="${esc(c.email || '')}"></label>
<label>Téléphone<input name="phone" value="${esc(c.phone || '')}"></label>
<label>Type d'entreprise (pour le tarif)<select name="kind"><option value="etablie"${c.kind !== 'startup' ? ' selected' : ''}>Établie · 10 % du salaire annuel brut</option><option value="startup"${c.kind === 'startup' ? ' selected' : ''}>Start-up · forfait CHF 5'000</option></select></label>
<label>Prochaine relance<input name="next_follow" type="date" value="${esc(c.next_follow || '')}"></label>
<label>Notes<textarea name="notes">${esc(c.notes || '')}</textarea></label>
<button class="pri" style="margin-top:10px">Enregistrer</button> <button type="button" data-pitch="${esc(k)}">Rédiger un e-mail de prospection</button></form>
<h3 style="margin-top:22px;font-size:19px">Annonces</h3>${s.offers.map((g) => `<p style="margin:8px 0">${okUrl(g.url) ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.title)}</a>` : esc(g.title)}<br><span class="small muted">${esc(g.location || '')} · ${esc(g.source)} · ${frD(g.posted_at)}${isOld(g) ? ' · ouverte depuis ' + age(g.posted_at) + ' j' : ''}</span></p>`).join('') || '<p class="muted">Aucune annonce en cours.</p>'}
<h3 style="margin-top:18px;font-size:19px">Historique</h3><ul class="hist">${(c.hist || []).map((h) => `<li><span class="muted">${frD(h.d)}</span> · ${esc(h.t)}</li>`).join('') || '<li class="muted">Aucun échange noté.</li>'}</ul>
<form id="hF" class="bar" style="margin-top:8px"><input name="t" placeholder="Noter un échange (appel, e-mail…)" aria-label="Noter un échange"><button>Ajouter</button></form>`);
  $('#coF').onsubmit = async (e) => { e.preventDefault(); await saveCo(k, Object.fromEntries(new FormData(e.target))); $('#coF button.pri').textContent = 'Enregistré'; };
  $('#hF').onsubmit = async (e) => { e.preventDefault(); const t = e.target.t.value.trim(); if (t) { await saveCo(k, {}, t); openCo(k); } };
  $('#dr').dataset.k = k;
}

/* ---------- IA ---------- */
async function ai(body) {
  const { data, error } = await sb.functions.invoke('ai', { body });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error || error.message);
  if (data?.error) throw new Error(data.error);
  return data;
}
async function pitch(k, cand) {
  const c = co(k), s = coStats().find((x) => x.key === k) || { name: c.name || k, offers: [] };
  openDr(`<button class="x" data-close>Fermer</button><h2 id="drT">E-mail pour ${esc(c.name || s.name)}</h2><p class="muted small" id="pm">Claude rédige…</p><textarea id="pt" style="min-height:340px"></textarea><div class="bar" style="margin-top:8px"><button id="pc" class="pri">Copier</button>${c.email ? `<a href="mailto:${esc(c.email)}">Ouvrir dans la messagerie</a> <span class="small muted">${esc(c.email)}</span>` : ''}</div>`);
  $('#pc').onclick = async () => { try { await navigator.clipboard.writeText($('#pt').value); $('#pc').textContent = 'Copié'; } catch { $('#pt').select(); } };
  const tarif = c.kind === 'startup' ? "forfait fixe de CHF 5'000 par recrutement abouti, sans pourcentage sur le salaire" : '10 % du salaire annuel brut, uniquement en cas de succès';
  const offers = s.offers.slice(0, 6).map((g) => `- ${g.title} (${g.location || ''}, publiée le ${g.posted_at || '?'}, ouverte depuis ${age(g.posted_at) ?? '?'} jours)`).join('\n') || '- aucune annonce précise';
  const prompt = `Tu écris un e-mail de prospection B2B en français de Suisse romande (vouvoiement, ton direct et chaleureux, pas de formules creuses, 120 à 160 mots, aucun emoji).
Expéditrice : Noura Schärer, TalentFlux, cabinet de recrutement et chasse de têtes en Suisse romande, approche directe et ciblée (pas d'annonces). Tarif à mentionner en une phrase : ${tarif}.
Entreprise : ${c.name || s.name}. ${c.contact ? 'Contact : ' + c.contact + '.' : 'Contact inconnu : formule « Madame, Monsieur ».'}
Annonces ouvertes :\n${offers}
${cand ? `Angle : présenter un candidat anonymisé qui correspond, sans nom ni employeur : ${cand}` : 'Angle : si une annonce est ouverte depuis plus de 3 semaines, le mentionner avec tact (poste difficile à pourvoir, réseau passif). Sinon, proposer un échange de 15 minutes.'}
Commence par une ligne « Objet : … », puis le corps, puis cette signature exacte :\n${SIG}\nRéponds uniquement avec l'e-mail.`;
  try { const r = await ai({ action: 'pitch', prompt }); $('#pt').value = r.text; $('#pm').textContent = 'Relisez et ajustez avant envoi.'; }
  catch (e) {
    $('#pm').textContent = 'Rédaction par Claude indisponible (' + e.message + '). Modèle de base ci-dessous.';
    $('#pt').value = `Objet : Vos recrutements chez ${c.name || s.name}\n\nMadame, Monsieur,\n\nJ'ai vu que vous recrutez actuellement :\n${offers}\n\nTalentFlux accompagne les entreprises de Suisse romande par approche directe, auprès de candidats qui ne répondent pas aux annonces. Notre tarif : ${tarif}.\n\nSeriez-vous disponible 15 minutes cette semaine pour en parler ?\n\nMeilleures salutations\n\n${SIG}`;
  }
}

/* ---------- recherche immédiate ---------- */
$('#liveF').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('#lq').value.trim(), l = $('#ll').value.trim() || 'Suisse romande';
  if (!q) return;
  $('#lgo').disabled = true; toast('Recherche en cours, cela peut prendre une minute…');
  try {
    const { data, error } = await sb.functions.invoke('search-now', { body: { q, loc: l } });
    if (error || data?.error) throw new Error(data?.error || (await error.context?.json?.().catch(() => null))?.error || error.message);
    await loadJobs(); F.q = q; $('#fq').value = q; renderAll();
    toast(data.found ? `${data.found} annonces trouvées, dont ${data.added} nouvelles. La liste est filtrée sur « ${q} ».` : 'Aucun résultat. Essayez un titre plus court ou un autre lieu.');
  } catch (err) { toast('Recherche impossible : ' + err.message); }
  finally { $('#lgo').disabled = false; }
};
$('#lsave').onclick = () => { const q = $('#lq').value.trim(); if (!q) { $('#lq').focus(); return; } addSearch(q, $('#ll').value.trim()); toast(`« ${q} » sera recherché chaque matin.`); };

/* ---------- recherches & réglages ---------- */
async function addSearch(q, l) {
  const d = { q, loc: l || 'Suisse romande', active: true };
  const { data, error } = await sb.from('radar_searches').upsert(d, { onConflict: 'q,loc' }).select().single();
  if (error) { toast('Enregistrement impossible : ' + error.message); return; }
  S.searches.set(data.id, data); renderSearches();
}
function renderSearches() {
  $('#slist').innerHTML = [...S.searches.values()].sort((a, b) => a.q.localeCompare(b.q)).map((s) => `<div class="srow"><span><b>${esc(s.q)}</b> <span class="muted small">· ${esc(s.loc)}</span></span><button data-dels="${esc(s.id)}">Retirer</button></div>`).join('') || '<p class="muted">Aucune recherche enregistrée.</p>';
  const src = S.run?.sources || {};
  $('#srcs').innerHTML = [['Indeed', 'Apify'], ['LinkedIn', 'Apify, annonces publiques sans connexion'], ['jobs.ch', 'Apify, avec jobup.ch']].map(([n, d]) => `<li><b>${n}</b> <span class="small muted">· ${d} · ${src[n] ? esc(src[n]) : 'pas encore lancée'}</span></li>`).join('');
  if (document.activeElement !== $('#agT')) $('#agT').value = (S.settings?.agencies || DEF_AG).join('\n');
}
$('#sF').onsubmit = (e) => { e.preventDefault(); addSearch($('#sq').value.trim(), $('#sl').value.trim()); $('#sq').value = ''; };
$('#agS').onclick = async () => {
  const list = $('#agT').value.split('\n').map((s) => s.trim()).filter(Boolean);
  S.settings = { id: 1, agencies: list };
  const { error } = await sb.from('radar_settings').upsert(S.settings);
  $('#agM').textContent = error ? 'Échec : ' + error.message : 'Enregistré.'; renderAll();
};

/* ---------- export CSV ---------- */
$('#expB').onclick = () => {
  const rows = [['Entreprise', 'Statut', 'Annonces', 'Annonces 3 sem.+', 'Contact', 'E-mail', 'Téléphone', 'Prochaine relance', 'Notes']];
  for (const s of coStats().filter((s) => !isAg(s.name)).sort((a, b) => b.score - a.score)) { const c = co(s.key); rows.push([s.name, ST[s.st], s.n, s.old, c.contact || '', c.email || '', c.phone || '', c.next_follow || '', (c.notes || '').replace(/\n/g, ' ')]); }
  const csv = '﻿' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `talentflux-entreprises-${today()}.csv`; a.click();
};

/* ---------- CV ---------- */
const LIB = { pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', pdfw: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js', docx: 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js' };
const loadJs = (src) => new Promise((ok, ko) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Bibliothèque non chargée')); document.head.appendChild(s); });
async function fileText(f) {
  const ext = f.name.split('.').pop().toLowerCase();
  if (ext === 'pdf') {
    await loadJs(LIB.pdf); window.pdfjsLib.GlobalWorkerOptions.workerSrc = LIB.pdfw;
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
    let t = ''; for (let i = 1; i <= Math.min(pdf.numPages, 8); i++) { const c = await (await pdf.getPage(i)).getTextContent(); t += c.items.map((x) => x.str).join(' ') + '\n'; }
    return t;
  }
  if (ext === 'docx') { await loadJs(LIB.docx); return (await window.mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value; }
  if (ext === 'txt') return f.text();
  throw new Error('Format non pris en charge. Utilisez PDF ou .docx (un ancien .doc doit être réenregistré en .docx).');
}
const STOP = new Set('avec pour dans des les une sur par aux est son ses plus vous nous chez sans tout tous leur mais comme ainsi entre the and for with from that this ans experience annee annees mois'.split(' '));
const toks = (s) => norm(s).split(/[^a-z0-9+#]+/).filter((w) => w.length > 2 && !STOP.has(w));
function localRank(text, prof) {
  const bag = new Set(toks(text + ' ' + (prof?.skills || []).join(' ') + ' ' + (prof?.title || ''))), pv = prof?.vertical;
  return groups().filter((g) => !g.hidden && !isAg(g.company) && co(g.company_key).status !== 'cold').map((g) => { const tt = toks(g.title); let s = tt.length ? tt.filter((w) => bag.has(w)).length / tt.length : 0; if (pv && verts(g.title).includes(pv)) s += 0.3; return { g, s }; }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 40);
}
async function matchCv(text, name, id) {
  const msg = $('#cvmsg'); let prof = null;
  msg.textContent = 'Claude lit le CV…';
  try { prof = (await ai({ action: 'profile', text })).profile; } catch (e) { msg.textContent = 'Lecture par Claude impossible (' + e.message + ') : matching par mots-clés seulement.'; }
  const cands = localRank(text, prof);
  let matches = cands.slice(0, 15).map((x) => ({ id: x.g.id, score: Math.round(Math.min(1, x.s) * 100), why: 'Mots-clés en commun avec l\'intitulé.' }));
  if (prof && cands.length) {
    msg.textContent = 'Claude compare le profil aux annonces…';
    try { const r = await ai({ action: 'rank', profile: prof, candidates: cands.map((x) => ({ id: x.g.id, title: x.g.title, company: x.g.company, location: x.g.location })) }); if (Array.isArray(r.matches)) matches = r.matches.filter((m) => S.jobs.has(m.id)).slice(0, 15); } catch { /* garde le classement local */ }
  }
  const doc = { name: prof?.name || name.replace(/\.[^.]+$/, ''), file: name, profile: prof, matches, text: text.slice(0, 6000), matched_at: new Date().toISOString() };
  const q = id ? sb.from('radar_cvs').update(doc).eq('id', id).select().single() : sb.from('radar_cvs').insert(doc).select().single();
  const { data, error } = await q;
  if (error) { msg.textContent = 'Enregistrement impossible : ' + error.message; return; }
  S.cvs.set(data.id, data); cvSel = data.id; renderCvList();
  msg.textContent = matches.length ? `${matches.length} annonces correspondantes.` : 'Aucune annonce correspondante pour l\'instant. Ajoutez des recherches adaptées à ce profil.';
}
async function onCv(f) {
  if (!f) return; $('#cvmsg').textContent = 'Lecture du fichier…';
  try { const t = await fileText(f); if (t.trim().length < 80) throw new Error('Texte illisible : le PDF est peut-être une image scannée.'); await matchCv(t, f.name, null); }
  catch (e) { $('#cvmsg').textContent = e.message || String(e); }
}
$('#cvin').onchange = (e) => onCv(e.target.files[0]);
const dz = $('#drop'); dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); onCv(e.dataTransfer.files[0]); };
function renderCvList() {
  $('#cvlist').innerHTML = [...S.cvs.values()].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).map((c) => `<button data-cv="${esc(c.id)}" aria-pressed="${c.id === cvSel}"><b>${esc(c.name)}</b><br><span class="small muted">${esc(c.profile?.title || c.file)} · ${(c.matches || []).length} annonces</span></button>`).join('') || '<p class="muted small">Aucun CV importé.</p>';
  renderCv();
}
function renderCv() {
  const c = S.cvs.get(cvSel);
  if (!c) { $('#cvdetail').innerHTML = '<p class="muted">Choisissez un candidat ou déposez un CV.</p>'; return; }
  const p = c.profile || {}, ms = (c.matches || []).map((m) => ({ ...m, j: S.jobs.get(m.id) })).filter((m) => m.j);
  $('#cvdetail').innerHTML = `<div class="prof"><h3>${esc(c.name)}</h3><p style="margin:4px 0">${esc(p.title || '')}${p.seniority ? ' · ' + esc(p.seniority) : ''}${p.years ? ' · ' + esc(p.years) + ' ans' : ''}${p.location ? ' · ' + esc(p.location) : ''}</p>${p.summary ? `<p class="small" style="margin:6px 0">${esc(p.summary)}</p>` : ''}<div class="chips">${(p.skills || []).map((s) => `<span class="chip">${esc(s)}</span>`).join('')}${(p.languages || []).map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>
<div class="bar" style="margin:10px 0 0"><button data-rematch="${esc(c.id)}">Relancer le matching</button><button data-delcv="${esc(c.id)}">Supprimer ce CV</button><span class="small muted">Matching du ${frD((c.matched_at || '').slice(0, 10))}</span></div></div>
<h3 style="font-size:20px">Annonces correspondantes</h3>${ms.map((m) => `<div class="m"><div class="pc">${esc(m.score)}</div><div><b>${okUrl(m.j.url) ? `<a href="${esc(m.j.url)}" target="_blank" rel="noopener">${esc(m.j.title)}</a>` : esc(m.j.title)}</b><div class="meta"><button class="co" data-co="${esc(m.j.company_key)}">${esc(m.j.company)}</button><span>${esc(m.j.location || '')}</span><span>${frD(m.j.posted_at)}</span>${co(m.j.company_key).status ? `<span class="st st-${co(m.j.company_key).status}">${esc(ST[co(m.j.company_key).status])}</span>` : ''}</div><p class="small" style="margin:4px 0">${esc(m.why)}</p><button data-pitchc="${esc(m.j.company_key)}">E-mail : présenter ce candidat</button></div></div>`).join('') || '<p class="muted">Aucune correspondance enregistrée.</p>'}`;
}

/* ---------- événements ---------- */
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (d.co) openCo(d.co);
  else if (d.close !== undefined) closeDr();
  else if (d.pitch) pitch(d.pitch);
  else if (d.pitchc) { const p = S.cvs.get(cvSel)?.profile || {}; pitch(d.pitchc, `${p.title || ''}, ${p.seniority || ''}, ${p.years || '?'} ans d'expérience, ${p.location || ''}. ${p.summary || ''} Compétences : ${(p.skills || []).slice(0, 8).join(', ')}.`); }
  else if (d.setst !== undefined) { const k = $('#dr').dataset.k; await setStatus(k, d.setst); openCo(k); }
  else if (d.hide) { const j = S.jobs.get(d.hide); if (j) { j.hidden = true; renderAll(); await sb.from('radar_jobs').update({ hidden: true }).eq('id', d.hide); } }
  else if (d.dels) { S.searches.delete(d.dels); renderSearches(); await sb.from('radar_searches').delete().eq('id', d.dels); }
  else if (d.cv) { cvSel = d.cv; renderCvList(); }
  else if (d.rematch) { const c = S.cvs.get(d.rematch); if (c) matchCv(c.text || '', c.file || c.name, c.id); }
  else if (d.delcv) { S.cvs.delete(d.delcv); cvSel = null; renderCvList(); await sb.from('radar_cvs').delete().eq('id', d.delcv); }
});
document.addEventListener('change', (e) => { const k = e.target.dataset?.st; if (k !== undefined) setStatus(k, e.target.value); });
$('#ov').addEventListener('click', (e) => { if (e.target.id === 'ov') closeDr(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDr(); });
const bindF = (id, key, ev = 'input') => $(id).addEventListener(ev, (e) => { F[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; F.limit = 120; renderJobs(); });
bindF('#fq', 'q'); bindF('#fsrc', 'src', 'change'); bindF('#fcan', 'can', 'change'); bindF('#fvert', 'vert', 'change'); bindF('#fage', 'age', 'change'); bindF('#fst', 'st', 'change'); bindF('#fag', 'ag', 'change');
$('#moreB').onclick = () => { F.limit += 120; renderJobs(); };
$('#cq').oninput = renderCos; $('#cst').onchange = renderCos;
$('#outB').onclick = async () => { try { sessionStorage.removeItem('tf_admin'); } catch {} await sb.auth.signOut(); if (LOGIN_URL) location.href = '/admin'; else location.reload(); };

/* ---------- données & connexion ---------- */
async function all(table, order) {
  const out = []; let from = 0;
  for (;;) {
    let q = sb.from(table).select('*').range(from, from + 999);
    if (order) q = q.order(order, { ascending: false });
    const { data, error } = await q; if (error) throw error;
    out.push(...data); if (data.length < 1000) return out; from += 1000;
  }
}
async function loadJobs() { S.jobs = new Map((await all('radar_jobs', 'first_seen')).map((j) => [j.id, j])); }
async function load() {
  $('#runline').textContent = 'Chargement des annonces…';
  try {
    const [, cos, searches, cvs, settings, runs] = await Promise.all([
      loadJobs(), all('radar_companies'), all('radar_searches'), all('radar_cvs'),
      sb.from('radar_settings').select('*').eq('id', 1).maybeSingle(),
      sb.from('radar_runs').select('*').order('ran_at', { ascending: false }).limit(1),
    ]);
    S.cos = new Map(cos.map((c) => [c.key, c])); S.searches = new Map(searches.map((s) => [s.id, s])); S.cvs = new Map(cvs.map((c) => [c.id, c]));
    S.settings = settings.data || null; S.run = runs.data?.[0] || null;
    const { data: m } = await sb.from('radar_members').select('email').maybeSingle();
    if (!m) $('#runline').textContent = 'Ce compte n\'a pas accès aux données. Seul le compte propriétaire peut les voir.';
    renderAll(); if (!m) return;
  } catch (e) { $('#runline').textContent = 'Lecture impossible : ' + (e.message || e); }
}
$('#loginF').onsubmit = async (e) => {
  e.preventDefault();
  $('#lmsg2').textContent = 'Connexion…';
  const { error } = await sb.auth.signInWithPassword({ email: $('#lemail').value.trim(), password: $('#lpwd').value });
  $('#lmsg2').textContent = error ? (/invalid/i.test(error.message) ? 'E-mail ou mot de passe incorrect.' : 'Connexion impossible : ' + error.message) : '';
};
$('#forgot').onclick = async () => {
  const email = $('#lemail').value.trim();
  if (!email) { $('#lmsg2').textContent = 'Indiquez d\'abord votre e-mail.'; $('#lemail').focus(); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  $('#lmsg2').textContent = error ? 'Envoi impossible : ' + error.message : 'Un lien pour choisir un nouveau mot de passe vous a été envoyé.';
};
$('#newPwdF').onsubmit = async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $('#npwd').value });
  if (error) { $('#nmsg').textContent = 'Échec : ' + error.message; return; }
  history.replaceState(null, '', location.pathname);
  $('#login').classList.add('hide'); if (!S.loaded) { S.loaded = true; load(); }
};
renderAll();
let recovery = /type=recovery/.test(location.hash);
sb.auth.onAuthStateChange((ev, session) => {
  if (!session && LOGIN_URL && ev === 'SIGNED_OUT') return;
  if (ev === 'PASSWORD_RECOVERY') recovery = true;
  if (session && recovery) { $('#login').classList.remove('hide'); $('#loginF').classList.add('hide'); $('#newPwdF').classList.remove('hide'); $('#npwd').focus(); return; }
  if (!session && LOGIN_URL && ev === 'INITIAL_SESSION') { location.replace(LOGIN_URL); return; }
  $('#login').classList.toggle('hide', !!session || !!LOGIN_URL);
  if (session && !S.loaded) { S.loaded = true; load(); }
});
