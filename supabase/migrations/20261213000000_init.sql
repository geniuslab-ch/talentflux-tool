-- Radar TalentFlux : schéma initial
-- Toutes les tables sont préfixées radar_ pour cohabiter avec le reste du projet TalentFlux.
-- Accès réservé aux adresses e-mail listées dans radar_members.

create table public.radar_members (
  email text primary key,
  created_at timestamptz not null default now()
);

create or replace function public.radar_is_member() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (
  select 1 from public.radar_members
  where lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
) $$;

create table public.radar_jobs (
  id text primary key,
  title text not null,
  company text not null,
  company_key text not null,
  location text,
  canton text,
  source text not null,
  url text,
  posted_at date,
  first_seen date not null default current_date,
  last_seen date not null default current_date,
  job_type text,
  description text,
  queries text[] not null default '{}',
  hidden boolean not null default false
);
create index radar_jobs_company_key_idx on public.radar_jobs (company_key);
create index radar_jobs_first_seen_idx on public.radar_jobs (first_seen desc);

create table public.radar_companies (
  key text primary key,
  name text not null,
  status text not null default '' check (status in ('', 'contacte', 'cold', 'warm', 'hot')),
  contact text,
  email text,
  phone text,
  kind text not null default 'etablie' check (kind in ('etablie', 'startup')),
  next_follow date,
  notes text,
  hist jsonb not null default '[]',
  updated_at timestamptz not null default now()
);

create table public.radar_searches (
  id uuid primary key default gen_random_uuid(),
  q text not null,
  loc text not null default 'Suisse romande',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (q, loc)
);

create table public.radar_cvs (
  id uuid primary key default gen_random_uuid(),
  name text,
  file text,
  profile jsonb,
  matches jsonb not null default '[]',
  text text,
  created_at timestamptz not null default now(),
  matched_at timestamptz
);

create table public.radar_settings (
  id int primary key default 1 check (id = 1),
  agencies text[]
);

create table public.radar_runs (
  id bigserial primary key,
  ran_at timestamptz not null default now(),
  added int,
  sources jsonb,
  note text
);

alter table public.radar_members enable row level security;
alter table public.radar_jobs enable row level security;
alter table public.radar_companies enable row level security;
alter table public.radar_searches enable row level security;
alter table public.radar_cvs enable row level security;
alter table public.radar_settings enable row level security;
alter table public.radar_runs enable row level security;

create policy "members see themselves" on public.radar_members
  for select to authenticated using (lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', '')));

create policy "members all" on public.radar_jobs for all to authenticated using ((select public.radar_is_member())) with check ((select public.radar_is_member()));
create policy "members all" on public.radar_companies for all to authenticated using ((select public.radar_is_member())) with check ((select public.radar_is_member()));
create policy "members all" on public.radar_searches for all to authenticated using ((select public.radar_is_member())) with check ((select public.radar_is_member()));
create policy "members all" on public.radar_cvs for all to authenticated using ((select public.radar_is_member())) with check ((select public.radar_is_member()));
create policy "members all" on public.radar_settings for all to authenticated using ((select public.radar_is_member())) with check ((select public.radar_is_member()));
create policy "members read" on public.radar_runs for select to authenticated using ((select public.radar_is_member()));

-- Votre adresse de connexion (à remplacer avant d'exécuter)
insert into public.radar_members (email) values ('VOTRE_EMAIL@exemple.ch');

-- Recherches de départ (verticales TalentFlux)
insert into public.radar_searches (q, loc) values
  ('développeur', 'Lausanne'),
  ('ingénieur', 'Genève'),
  ('comptable', 'Lausanne'),
  ('juriste', 'Genève'),
  ('chef de projet construction', 'Vaud'),
  ('gérant d''immeubles', 'Lausanne'),
  ('paysagiste', 'Suisse romande'),
  ('commercial', 'Fribourg');
