# Radar TalentFlux

Outil privé de prospection pour TalentFlux : il regroupe les offres d'emploi (Indeed, LinkedIn, jobs.ch, jobup.ch), suit les entreprises dans un mini-CRM (cold, warm, hot) et rapproche des CV des annonces ouvertes.

## Ce que fait l'outil

- **Annonces** : recherche immédiate par titre de poste, filtres (source, canton, verticale, ancienneté, statut), doublons entre sources fusionnés, agences de placement masquées.
- **Règle cold** : une entreprise marquée cold disparaît des annonces, sauf si l'une de ses offres est ouverte depuis 3 semaines ou plus. Elle réapparaît alors avec un badge « à relancer ».
- **Entreprises** : score de priorité (nombre d'annonces, postes difficiles à pourvoir, statut), fiche avec contact, tarif (10 % ou forfait CHF 5'000), date de relance, notes et historique. Liste « à relancer aujourd'hui ». Export CSV.
- **Candidats** : import d'un CV en PDF ou .docx, profil extrait par Claude, annonces correspondantes avec un score, et e-mail qui présente le candidat de façon anonyme.
- **E-mails de prospection** rédigés par Claude à partir des annonces de l'entreprise.
- **Mise à jour quotidienne** par GitHub Actions, via Apify.

## Architecture

| Élément | Où |
|---|---|
| Interface (HTML + JS, sans build) | `index.html`, `app.js`, `config.js`, servie sur talentflux.ch/admin/radar |
| Base de données et connexion | Supabase, projet TalentFlux, tables `radar_*` |
| IA (CV, matching, e-mails) | Fonction Supabase `ai` (API Anthropic) |
| Recherche immédiate | Fonction Supabase `search-now` (Apify) |
| Mise à jour quotidienne | `.github/workflows/daily.yml` → `scripts/refresh.mjs` |
| Sources Apify (Actors, paramètres) | `scripts/sources.mjs` (copie dans `supabase/functions/search-now/`) |

## Installation

### 1. Base de données

Dans Supabase → SQL Editor :

1. Ouvrir `supabase/migrations/20261213000000_init.sql`, exécuter (l'accès est réservé à info@talentflux.ch).
2. Exécuter `supabase/seed.sql` (60 annonces de départ).

Pour ajouter une personne plus tard : `insert into public.radar_members (email) values ('collegue@talentflux.ch');`

### 3. Fonctions

```bash
supabase link --project-ref aaknzniigmmrdjlakiry
supabase secrets set ANTHROPIC_API_KEY=... APIFY_TOKEN=...
supabase functions deploy ai
supabase functions deploy search-now
```

### 4. Interface

L'outil est servi par le site TalentFlux sur **https://talentflux.ch/admin/radar** (fichiers dans `public/admin/radar` du dépôt `geniuslab-ch/TalentFlux`, lien depuis l'admin). Après une modification de `index.html`, `app.js` ou `config.js` ici, lancer `scripts/sync-to-site.sh ../TalentFlux` puis pousser le site.

Supabase → Authentication → URL Configuration : ajouter `https://talentflux.ch/admin/**` dans *Redirect URLs*.

### 5. Mise à jour quotidienne

GitHub → Settings → Secrets and variables → Actions : ajouter `APIFY_TOKEN`, `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`. Le workflow tourne chaque matin ; il peut aussi être lancé à la main (onglet Actions, avec une liste de sources en option).

## Changer de source Apify

Les Actors sont définis dans `scripts/sources.mjs` (nom et paramètres d'entrée). La lecture des résultats accepte les noms de champs courants (`title`/`positionName`, `company`/`companyName`, `url`/`jobUrl`, etc.). Après un changement, recopier le fichier dans `supabase/functions/search-now/` et redéployer `search-now`.

## Note

LinkedIn est lu via ses annonces publiques, sans connexion à un compte. L'usage des données extraites doit respecter les conditions des sites sources.
