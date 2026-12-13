// Mise à jour quotidienne : lance chaque recherche active sur chaque source Apify
// et ajoute les annonces dans Supabase. Exécuté par GitHub Actions (voir .github/workflows/daily.yml).
// Variables : APIFY_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SOURCES (optionnel, ex. "Indeed,LinkedIn")

import { SOURCES, normalize } from './sources.mjs';

const { APIFY_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!APIFY_TOKEN || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('APIFY_TOKEN, SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis.');
  process.exit(1);
}
const only = (process.env.SOURCES || '').split(',').map((s) => s.trim()).filter(Boolean);

const sb = async (path, opts = {}) => {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  if (!r.ok) throw new Error(`Supabase ${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json().catch(() => null);
};

async function runActor(actor, input) {
  const url = `https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?timeout=280&clean=true`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${APIFY_TOKEN}` },
    body: JSON.stringify(input),
  });
  if (!r.ok) throw new Error(`${actor}: ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

const searches = await sb('radar_searches?active=eq.true&select=q,loc');
const existing = new Set((await sb('radar_jobs?select=id')).map((j) => j.id));
const today = new Date().toISOString().slice(0, 10);
const stats = {};
let added = 0;

for (const [name, src] of Object.entries(SOURCES)) {
  if (only.length && !only.includes(name)) continue;
  stats[name] = { ok: 0, errors: 0, found: 0 };
  for (const s of searches) {
    try {
      const items = await runActor(src.actor, src.input(s.q, s.loc));
      const jobs = [];
      const seen = new Set();
      for (const it of Array.isArray(items) ? items : []) {
        const j = normalize(it, name, `${s.q} · ${s.loc}`);
        if (!j || seen.has(j.id)) continue;
        seen.add(j.id);
        if (!existing.has(j.id)) { added++; existing.add(j.id); }
        jobs.push({ ...j, last_seen: today });
      }
      if (jobs.length) {
        await sb('radar_jobs?on_conflict=id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(jobs),
        });
      }
      stats[name].ok++;
      stats[name].found += jobs.length;
      console.log(`${name} · ${s.q} · ${s.loc}: ${jobs.length}`);
    } catch (e) {
      stats[name].errors++;
      console.error(`${name} · ${s.q}: ${e.message}`);
    }
  }
}

const sources = Object.fromEntries(
  Object.entries(stats).map(([k, v]) => [k, v.errors && !v.ok ? 'en erreur' : `${v.found} annonces vues`]),
);
await sb('radar_runs', { method: 'POST', body: JSON.stringify({ added, sources, note: null }) });
console.log(`Terminé : ${added} nouvelles annonces.`);
