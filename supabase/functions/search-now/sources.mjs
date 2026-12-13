// Sources Apify et normalisation des annonces.
// Chaque source = un Actor Apify. Les noms et champs d'entrée peuvent être changés ici
// sans toucher au reste du code (les sorties sont lues de façon tolérante).

export const SOURCES = {
  Indeed: {
    actor: 'harshmaur~indeed-scraper',
    input: (q, loc) => ({ position: q, location: loc, country: 'ch', maxItems: 30 }),
  },
  LinkedIn: {
    actor: 'datasiphon~linkedin-jobs-scraper',
    input: (q, loc) => ({ keywords: q, location: `${loc}, Switzerland`, maxResults: 30, maxItems: 30 }),
  },
  'jobs.ch': {
    // Couvre jobs.ch et jobup.ch en une seule exécution ; la source exacte est lue sur chaque annonce.
    actor: 'mftira~swiss-jobs-scraper',
    input: (q, loc) => ({ searchQueries: [q], location: loc, sites: ['jobs.ch', 'jobup.ch'], maxResults: 30 }),
  },
};

const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), o);
const pick = (o, keys) => {
  for (const k of keys) {
    const v = get(o, k);
    if (v != null && v !== '') return typeof v === 'object' ? (v.name || v.text || v.label || '') : String(v);
  }
  return '';
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const companyKey = (n) =>
  norm(n).replace(/\b(sa|ag|sarl|gmbh|ltd|inc)\b/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'inconnu';
export const hash = (s) => {
  let h = 5381;
  for (const c of String(s)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
};

const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parsePosted(v) {
  if (!v) return null;
  if (typeof v === 'number') return fmt(new Date(v > 1e12 ? v : v * 1000));
  const s = String(v).trim();
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const rel = norm(s).match(/(\d+)\+?\s*(day|jour|tag|hour|heure|stunde|week|semaine|woche|month|mois|monat)/);
  if (rel) {
    const n = Number(rel[1]);
    const unit = rel[2];
    const days = /day|jour|tag/.test(unit) ? n : /week|semaine|woche/.test(unit) ? n * 7 : /month|mois|monat/.test(unit) ? n * 30 : 0;
    const d = new Date();
    d.setDate(d.getDate() - days);
    return fmt(d);
  }
  if (/today|aujourd|heute|just|instant/.test(norm(s))) return fmt(new Date());
  const d = new Date(s);
  return isNaN(d) ? null : fmt(d);
}

const CITIES = {
  lausanne: 'VD', renens: 'VD', morges: 'VD', nyon: 'VD', vevey: 'VD', montreux: 'VD', yverdon: 'VD', gland: 'VD', aigle: 'VD', payerne: 'VD', echallens: 'VD', crissier: 'VD', ecublens: 'VD', prilly: 'VD', pully: 'VD', rolle: 'VD', bussigny: 'VD',
  geneve: 'GE', geneva: 'GE', genf: 'GE', carouge: 'GE', meyrin: 'GE', vernier: 'GE', lancy: 'GE', 'plan-les-ouates': 'GE',
  fribourg: 'FR', freiburg: 'FR', bulle: 'FR', morat: 'FR', murten: 'FR', 'chatel-saint-denis': 'FR', dudingen: 'FR', guin: 'FR',
  sion: 'VS', sitten: 'VS', martigny: 'VS', monthey: 'VS', sierre: 'VS', brig: 'VS', visp: 'VS',
  neuchatel: 'NE', 'la chaux-de-fonds': 'NE', 'le locle': 'NE', boudry: 'NE', marin: 'NE',
  bienne: 'BE', biel: 'BE', berne: 'BE', bern: 'BE', 'saint-imier': 'BE', moutier: 'BE',
  delemont: 'JU', porrentruy: 'JU', zurich: 'ZH', basel: 'BS', bale: 'BS',
};
export function canton(loc) {
  const s = String(loc || '');
  const m = s.match(/\b(VD|GE|FR|VS|NE|BE|JU|ZH|BS|BL|AG|LU|SO|TI|ZG|SG)\b/);
  if (m) return m[1];
  const n = norm(s);
  for (const [city, c] of Object.entries(CITIES)) if (n.includes(city)) return c;
  if (/vaud/.test(n)) return 'VD';
  if (/valais|wallis/.test(n)) return 'VS';
  return null;
}

export function normalize(item, defaultSource, q) {
  const title = pick(item, ['title', 'positionName', 'jobTitle', 'position', 'name']);
  const company = pick(item, ['company', 'companyName', 'company_name', 'employer', 'employerName', 'hiringOrganization', 'company.name']);
  const url = pick(item, ['url', 'jobUrl', 'job_url', 'link', 'jobLink', 'applyUrl', 'externalApplyLink', 'detailUrl']);
  if (!title || !url) return null;
  const location = pick(item, ['location', 'place', 'jobLocation', 'formattedLocation', 'city', 'town', 'workplace']);
  const siteRaw = norm(pick(item, ['site', 'sourcePortal', 'source', 'platform', 'portal']) + ' ' + url);
  const source = /jobup/.test(siteRaw) ? 'jobup.ch' : /jobs\.ch/.test(siteRaw) ? 'jobs.ch' : defaultSource;
  const desc = pick(item, ['description', 'descriptionText', 'snippet', 'summary']);
  return {
    id: 'j' + hash(url),
    title: title.trim(),
    company: (company || 'Entreprise inconnue').trim(),
    company_key: companyKey(company || 'Entreprise inconnue'),
    location: location || null,
    canton: canton(location),
    source,
    url,
    posted_at: parsePosted(pick(item, ['postedAt', 'postedDate', 'datePosted', 'publicationDate', 'publishedAt', 'pubDate', 'postingDate', 'date', 'postedText', 'posted'])),
    job_type: pick(item, ['jobType', 'employmentType', 'workload', 'contractType', 'job_type']) || null,
    description: desc ? desc.slice(0, 1500) : null,
    queries: [q],
  };
}
