// Recherche immédiate par titre de poste (Indeed via Apify), appelée depuis le bouton « Chercher ».
// Secret : APIFY_TOKEN.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { SOURCES, normalize } from './sources.mjs';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: member } = await sb.from('radar_members').select('email').maybeSingle();
    if (!member) return json({ error: 'Accès réservé aux membres.' }, 403);

    const { q, loc = 'Suisse romande', source = 'Indeed' } = await req.json();
    if (!q) return json({ error: 'Titre manquant' }, 400);
    const src = SOURCES[source as keyof typeof SOURCES];
    if (!src) return json({ error: 'Source inconnue' }, 400);

    const r = await fetch(`https://api.apify.com/v2/acts/${src.actor}/run-sync-get-dataset-items?timeout=120&clean=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('APIFY_TOKEN')}` },
      body: JSON.stringify(src.input(q, loc)),
    });
    if (!r.ok) return json({ error: `Apify ${r.status}: ${(await r.text()).slice(0, 200)}` }, 502);
    const items = await r.json();

    const { data: ex } = await sb.from('radar_jobs').select('id');
    const known = new Set((ex ?? []).map((j: { id: string }) => j.id));
    const today = new Date().toISOString().slice(0, 10);
    const seen = new Set<string>();
    const jobs = [];
    for (const it of Array.isArray(items) ? items : []) {
      const j = normalize(it, source, `${q} · ${loc}`);
      if (!j || seen.has(j.id)) continue;
      seen.add(j.id);
      jobs.push({ ...j, last_seen: today });
    }
    if (jobs.length) {
      const { error } = await sb.from('radar_jobs').upsert(jobs, { onConflict: 'id' });
      if (error) return json({ error: error.message }, 500);
    }
    return json({ found: jobs.length, added: jobs.filter((j) => !known.has(j.id)).length });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
