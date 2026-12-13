// Fonction IA : lecture de CV, classement des annonces, rédaction d'e-mails.
// Secrets : ANTHROPIC_API_KEY (obligatoire), ANTHROPIC_MODEL (optionnel).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function claude(prompt: string, maxTokens = 1500): Promise<string> {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': Deno.env.get('ANTHROPIC_API_KEY') ?? '',
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5',
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!r.ok) throw new Error(`Anthropic ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  return (d.content ?? []).map((c: { text?: string }) => c.text ?? '').join('');
}
const parseJson = (t: string) => {
  const m = t.match(/[\[{][\s\S]*[\]}]/);
  return JSON.parse(m ? m[0] : t);
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: member } = await sb.from('radar_members').select('email').maybeSingle();
    if (!member) return json({ error: 'Accès réservé aux membres.' }, 403);

    const body = await req.json();
    if (body.action === 'profile') {
      const t = await claude(`Extrais le profil de ce CV. Réponds uniquement en JSON strict :
{"name":"prénom nom ou null","title":"intitulé de poste visé ou actuel","seniority":"junior|confirmé|senior|direction","years":nombre,"location":"ville","languages":["…"],"skills":["8 à 15 compétences clés"],"vertical":"une parmi IT, Ingénierie, Finance, Paysagisme, Juridique, BTP, Immobilier, Commercial, Jeunes diplômés","summary":"2 phrases anonymisées, sans nom ni employeur"}

CV :
${String(body.text ?? '').slice(0, 14000)}`);
      return json({ profile: parseJson(t) });
    }
    if (body.action === 'rank') {
      const list = (body.candidates ?? []).map((c: Record<string, string>) => `${c.id} | ${c.title} | ${c.company} | ${c.location ?? ''}`).join('\n');
      const t = await claude(`Profil candidat : ${JSON.stringify(body.profile)}
Annonces candidates (id | titre | entreprise | lieu) :
${list}

Garde au maximum 15 annonces réellement pertinentes pour ce profil (métier, niveau, lieu). Réponds uniquement en JSON strict : [{"id":"…","score":0-100,"why":"une phrase en français"}], trié par score décroissant.`);
      return json({ matches: parseJson(t) });
    }
    if (body.action === 'pitch') {
      const t = await claude(String(body.prompt ?? '').slice(0, 8000), 900);
      return json({ text: t.trim() });
    }
    return json({ error: 'Action inconnue' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
