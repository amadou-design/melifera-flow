-- =====================================================================
-- Suivi Projets : charges détaillées (extraction Odoo ligne par ligne) et
-- import du fichier depuis l'écran Charges.
--
--  * Le fichier « Charges détaillées Melifera 2024-2026 » (2 662 écritures,
--    comptes 6, 8 et 2) remplace la première classification. Ses
--    catégories (nature × catégorie) deviennent celles de l'écran.
--  * La CEO (rôle DG) importe le fichier Excel depuis l'écran Charges :
--    le navigateur lit la feuille « Lignes » (et « Contrôle trimestres »),
--    envoie les écritures par lots, puis la base remplace toutes les
--    charges en une seule transaction. Rien n'est remplacé si un contrôle
--    échoue. Le même bouton servira pour les prochains fichiers.
--  * Contrôle : par trimestre, total des comptes 6 et 8 importés face au
--    total des charges du compte de résultat Odoo (feuille « Contrôle
--    trimestres »).
--  * Montants signés : avoirs, extournes et variations de stocks sont
--    négatifs, comme dans Odoo.
--  * Droits inchangés : lecture DG et Président seulement ; import DG.
--
-- Réexécutable. À coller après (ou sans) les scripts de la première
-- classification : il crée ce qui manque.
-- =====================================================================

-- 1. Tables de base (si la première migration n'a pas été appliquée) --------
create table if not exists public.suivi_charge_categories (
  id text primary key,
  libelle text not null,
  nature text not null check (nature in ('fixe', 'variable', 'investissement', 'a_verifier')),
  description text not null default '',
  ordre integer not null default 0
);

create table if not exists public.suivi_charges (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'classification-2024-2026',
  ligne integer not null,
  categorie_id text not null references public.suivi_charge_categories(id),
  annee integer not null check (annee between 2000 and 2100),
  date_charge date,
  piece text,
  libelle text not null default '',
  montant numeric(16, 0) not null,
  site text,
  compte_origine text,
  traitement text,
  statut text not null default 'compte'
    check (statut in ('compte', 'doublon_possible', 'nul', 'report')),
  remarque text,
  commentaire text,
  created_at timestamptz not null default now(),
  unique (source, ligne)
);
create index if not exists suivi_charges_categorie_date on public.suivi_charges (categorie_id, date_charge);

-- Une même catégorie peut exister dans deux natures (ex. « Entretien &
-- réparations » variable et à vérifier) ; les montants peuvent être négatifs.
alter table public.suivi_charge_categories drop constraint if exists suivi_charge_categories_libelle_key;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'suivi_charge_categories_nature_libelle_key') then
    alter table public.suivi_charge_categories
      add constraint suivi_charge_categories_nature_libelle_key unique (nature, libelle);
  end if;
end $$;
alter table public.suivi_charges drop constraint if exists suivi_charges_montant_check;

alter table public.suivi_charges add column if not exists compte_numero text;
alter table public.suivi_charges add column if not exists partenaire text;
alter table public.suivi_charges add column if not exists analytique text;
alter table public.suivi_charges add column if not exists journal text;

create table if not exists public.suivi_charge_comptes (
  numero text primary key,
  libelle text not null default '',
  classe text not null default ''
);

create table if not exists public.suivi_charges_controle (
  trimestre text primary key check (trimestre ~ '^\d{4}-T[1-4]$'),
  total_odoo numeric(16, 0) not null,
  nb_lignes integer
);

-- Imports : un lot d'écritures en attente, validé d'un coup.
create table if not exists public.suivi_charges_imports (
  id uuid primary key default gen_random_uuid(),
  fichier text not null,
  par uuid not null default auth.uid(),
  statut text not null default 'en_cours' check (statut in ('en_cours', 'valide', 'abandonne')),
  resume jsonb,
  created_at timestamptz not null default now(),
  valide_at timestamptz
);

create table if not exists public.suivi_charges_import_lignes (
  import_id uuid not null references public.suivi_charges_imports(id) on delete cascade,
  ligne integer not null,
  nature text not null,
  categorie text not null,
  date_charge date not null,
  piece text,
  compte text,
  compte_libelle text,
  classe text,
  libelle text,
  montant numeric(16, 0) not null,
  partenaire text,
  analytique text,
  journal text,
  doublon text,
  avoir boolean not null default false,
  raison text,
  primary key (import_id, ligne)
);

create table if not exists public.suivi_charges_import_controle (
  import_id uuid not null references public.suivi_charges_imports(id) on delete cascade,
  trimestre text not null,
  total_odoo numeric(16, 0) not null,
  nb_lignes integer,
  primary key (import_id, trimestre)
);

-- 2. Droits ------------------------------------------------------------------
create or replace function public.suivi_voit_charges()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or suivi_est_president()
$$;

-- Importer un fichier : la DG (CEO) seulement.
create or replace function public.suivi_importe_charges()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg')
$$;

revoke all on function public.suivi_voit_charges(), public.suivi_importe_charges() from public, anon;
grant execute on function public.suivi_voit_charges(), public.suivi_importe_charges() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['suivi_charge_categories', 'suivi_charges', 'suivi_charge_comptes',
                           'suivi_charges_controle', 'suivi_charges_imports',
                           'suivi_charges_import_lignes', 'suivi_charges_import_controle'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  -- Lecture directe : tables de résultat et journal des imports. Les
  -- écritures en attente ne se lisent pas ; tout import passe par les
  -- fonctions ci-dessous.
  foreach t in array array['suivi_charge_categories', 'suivi_charges', 'suivi_charge_comptes',
                           'suivi_charges_controle', 'suivi_charges_imports'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_lecture', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.suivi_voit_charges())',
                   t || '_lecture', t);
  end loop;
end $$;

-- 3. Import ------------------------------------------------------------------
create or replace function public.suivi_charges_import_debut(p_fichier text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not suivi_importe_charges() then
    raise exception 'Seule la CEO peut importer un fichier de charges.' using errcode = '42501';
  end if;
  -- Les imports restés en cours (page fermée) sont abandonnés.
  update suivi_charges_imports set statut = 'abandonne' where statut = 'en_cours';
  delete from suivi_charges_import_lignes l using suivi_charges_imports i
    where i.id = l.import_id and i.statut = 'abandonne';
  insert into suivi_charges_imports (fichier, par) values (left(coalesce(nullif(trim(p_fichier), ''), 'fichier'), 200), auth.uid())
    returning id into v_id;
  return v_id;
end $$;

-- Ajoute un lot d'écritures (tableau JSON d'objets).
create or replace function public.suivi_charges_import_lot(p_import uuid, p_lignes jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if not suivi_importe_charges() then
    raise exception 'Seule la CEO peut importer un fichier de charges.' using errcode = '42501';
  end if;
  if not exists (select 1 from suivi_charges_imports where id = p_import and statut = 'en_cours') then
    raise exception 'Import introuvable ou déjà terminé.';
  end if;
  insert into suivi_charges_import_lignes (import_id, ligne, nature, categorie, date_charge, piece, compte,
    compte_libelle, classe, libelle, montant, partenaire, analytique, journal, doublon, avoir, raison)
  select p_import, x.ligne, x.nature, x.categorie, x.date_charge, x.piece, x.compte, x.compte_libelle, x.classe,
         x.libelle, round(x.montant), x.partenaire, x.analytique, x.journal, x.doublon, coalesce(x.avoir, false), x.raison
  from jsonb_to_recordset(p_lignes) as x(ligne integer, nature text, categorie text, date_charge date, piece text,
    compte text, compte_libelle text, classe text, libelle text, montant numeric, partenaire text, analytique text,
    journal text, doublon text, avoir boolean, raison text)
  on conflict (import_id, ligne) do update set nature = excluded.nature, categorie = excluded.categorie,
    date_charge = excluded.date_charge, piece = excluded.piece, compte = excluded.compte,
    compte_libelle = excluded.compte_libelle, classe = excluded.classe, libelle = excluded.libelle,
    montant = excluded.montant, partenaire = excluded.partenaire, analytique = excluded.analytique,
    journal = excluded.journal, doublon = excluded.doublon, avoir = excluded.avoir, raison = excluded.raison;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Totaux Odoo par trimestre (feuille « Contrôle trimestres », facultative).
create or replace function public.suivi_charges_import_controle(p_import uuid, p_controle jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if not suivi_importe_charges() then
    raise exception 'Seule la CEO peut importer un fichier de charges.' using errcode = '42501';
  end if;
  insert into suivi_charges_import_controle (import_id, trimestre, total_odoo, nb_lignes)
  select p_import, x.trimestre, round(x.total_odoo), x.nb_lignes
  from jsonb_to_recordset(p_controle) as x(trimestre text, total_odoo numeric, nb_lignes integer)
  where x.trimestre ~ '^\d{4}-T[1-4]$'
  on conflict (import_id, trimestre) do update set total_odoo = excluded.total_odoo, nb_lignes = excluded.nb_lignes;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Valide l'import : remplace toutes les charges en une transaction.
create or replace function public.suivi_charges_import_valider(p_import uuid, p_attendu integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
  v_nat text;
  v_resume jsonb;
begin
  if not suivi_importe_charges() then
    raise exception 'Seule la CEO peut importer un fichier de charges.' using errcode = '42501';
  end if;
  if not exists (select 1 from suivi_charges_imports where id = p_import and statut = 'en_cours') then
    raise exception 'Import introuvable ou déjà terminé.';
  end if;
  select count(*) into v_n from suivi_charges_import_lignes where import_id = p_import;
  if v_n = 0 or v_n <> p_attendu then
    raise exception 'Import incomplet : % écritures reçues sur % attendues. Rien n''a été remplacé.', v_n, p_attendu;
  end if;
  select string_agg(distinct nature, ', ') into v_nat from suivi_charges_import_lignes
    where import_id = p_import and nature not in ('fixe', 'variable', 'investissement', 'a_verifier');
  if v_nat is not null then
    raise exception 'Nature inconnue dans le fichier : %. Rien n''a été remplacé.', v_nat;
  end if;

  -- Remplacement complet.
  delete from suivi_charges where true;
  delete from suivi_charge_categories where true;
  insert into suivi_charge_categories (id, libelle, nature, description, ordre)
  select case nature when 'fixe' then 'F' when 'variable' then 'V' when 'investissement' then 'I' else 'A' end
           || lpad(row_number() over (partition by nature order by categorie)::text, 2, '0'),
         categorie, nature,
         'Comptes : ' || array_to_string(comptes[1:3], ', '),
         case nature when 'fixe' then 100 when 'variable' then 200 when 'investissement' then 300 else 400 end
           + row_number() over (partition by nature order by total desc)
  from (select nature, categorie, sum(montant) total,
               array_agg(compte_libelle order by nb desc) filter (where compte_libelle is not null) comptes
          from (select nature, categorie, compte_libelle, sum(montant) montant, count(*) nb
                  from suivi_charges_import_lignes where import_id = p_import
                 group by 1, 2, 3) y
         group by 1, 2) x;

  insert into suivi_charge_comptes (numero, libelle, classe)
  select distinct on (compte) compte, coalesce(compte_libelle, ''), coalesce(classe, '')
    from suivi_charges_import_lignes where import_id = p_import and compte is not null
    order by compte, ligne
  on conflict (numero) do update set libelle = excluded.libelle, classe = excluded.classe;

  insert into suivi_charges (source, ligne, categorie_id, annee, date_charge, piece, compte_numero, compte_origine,
    libelle, montant, partenaire, analytique, journal, statut, remarque, commentaire)
  select 'odoo-detail', l.ligne, c.id, extract(year from l.date_charge)::int, l.date_charge, l.piece, l.compte,
         nullif(trim(coalesce(l.compte, '') || ' ' || coalesce(l.compte_libelle, '')), ''),
         coalesce(nullif(l.libelle, ''), ''), l.montant, l.partenaire, l.analytique, l.journal,
         case when l.doublon like 'D%' then 'doublon_possible' else 'compte' end,
         nullif(concat_ws(' ; ',
           case when l.doublon like 'D%' then 'Doublon probable ' || l.doublon
                when coalesce(l.doublon, '') <> '' then 'Achat par tête, ' || l.doublon end,
           case when l.avoir then 'Avoir / extourne (montant négatif)' end), ''),
         nullif(l.raison, '')
  from suivi_charges_import_lignes l
  join suivi_charge_categories c on c.nature = l.nature and c.libelle = l.categorie
  where l.import_id = p_import;

  if exists (select 1 from suivi_charges_import_controle where import_id = p_import) then
    delete from suivi_charges_controle where true;
    insert into suivi_charges_controle (trimestre, total_odoo, nb_lignes)
    select trimestre, total_odoo, nb_lignes from suivi_charges_import_controle where import_id = p_import;
  end if;

  select jsonb_build_object(
    'lignes', (select count(*) from suivi_charges),
    'categories', (select count(*) from suivi_charge_categories),
    'natures', (select jsonb_object_agg(nature, total) from (
                  select c.nature, sum(l.montant) total from suivi_charges l
                  join suivi_charge_categories c on c.id = l.categorie_id group by 1) t))
    into v_resume;
  update suivi_charges_imports set statut = 'valide', valide_at = now(), resume = v_resume where id = p_import;
  delete from suivi_charges_import_lignes where import_id = p_import;
  delete from suivi_charges_import_controle where import_id = p_import;
  return v_resume;
end $$;

revoke all on function public.suivi_charges_import_debut(text), public.suivi_charges_import_lot(uuid, jsonb),
  public.suivi_charges_import_controle(uuid, jsonb), public.suivi_charges_import_valider(uuid, integer)
  from public, anon;
grant execute on function public.suivi_charges_import_debut(text), public.suivi_charges_import_lot(uuid, jsonb),
  public.suivi_charges_import_controle(uuid, jsonb), public.suivi_charges_import_valider(uuid, integer)
  to authenticated;

-- 4. Vue Charges ---------------------------------------------------------------
create or replace function public.suivi_charges_vue()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
begin
  if not suivi_voit_charges() then
    raise exception 'Les charges sont réservées à la CEO et au Président.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'libelle', c.libelle, 'nature', c.nature,
               'description', c.description, 'ordre', c.ordre) order by c.ordre)
      from suivi_charge_categories c), '[]'::jsonb),
    'mois', coalesce((
      select jsonb_agg(jsonb_build_object('categorie', x.categorie_id, 'mois', x.mois,
               'montant', x.montant, 'nb', x.nb) order by x.mois, x.categorie_id)
      from (select categorie_id, to_char(date_charge, 'YYYY-MM') mois, sum(montant) montant, count(*) nb
              from suivi_charges
             where statut <> 'report' and date_charge is not null
             group by 1, 2) x), '[]'::jsonb),
    -- Rapprochement trimestriel avec le compte de résultat Odoo (comptes 6 et 8).
    'trimestres', coalesce((
      select jsonb_agg(jsonb_build_object('trimestre', t.trimestre, 'extrait', t.extrait,
               'odoo', t.total_odoo, 'investissements', t.invest) order by t.trimestre)
      from (select k.trimestre, k.total_odoo,
                   coalesce(sum(l.montant) filter (where left(l.compte_numero, 1) in ('6', '8')), 0) extrait,
                   coalesce(sum(l.montant) filter (where left(l.compte_numero, 1) = '2'), 0) invest
              from suivi_charges_controle k
              left join suivi_charges l
                on to_char(l.date_charge, 'YYYY') || '-T' || extract(quarter from l.date_charge) = k.trimestre
             group by k.trimestre, k.total_odoo) t), '[]'::jsonb),
    'controle', jsonb_build_object(
      'lignes', (select count(*) from suivi_charges),
      'doublons_possibles', (select jsonb_build_object('nb', count(*), 'montant', coalesce(sum(montant), 0))
                               from suivi_charges where statut = 'doublon_possible'),
      'reports', (select jsonb_build_object('nb', count(*), 'montant', coalesce(sum(montant), 0))
                    from suivi_charges where statut = 'report'),
      'avoirs', (select jsonb_build_object('nb', count(*), 'montant', coalesce(sum(montant), 0))
                   from suivi_charges where montant < 0),
      'sans_date', (select count(*) from suivi_charges where statut <> 'report' and date_charge is null),
      'premiere', (select min(date_charge) from suivi_charges where statut <> 'report'),
      'derniere', (select max(date_charge) from suivi_charges where statut <> 'report'),
      'import', (select max(created_at) from suivi_charges),
      'dernier_import', (select jsonb_build_object('fichier', i.fichier, 'le', i.valide_at, 'par', p.nom)
                           from suivi_charges_imports i left join suivi_profils p on p.id = i.par
                          where i.statut = 'valide' order by i.valide_at desc limit 1)),
    'droits', jsonb_build_object('import', suivi_importe_charges())
  );
end $$;

create or replace function public.suivi_charges_lignes(p_categorie text, p_annee integer default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
begin
  if not suivi_voit_charges() then
    raise exception 'Les charges sont réservées à la CEO et au Président.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'annee', l.annee, 'date', l.date_charge,
             'piece', l.piece, 'libelle', l.libelle, 'montant', l.montant, 'site', l.site,
             'compte', l.compte_origine, 'partenaire', l.partenaire, 'analytique', l.analytique,
             'statut', l.statut, 'remarque', l.remarque, 'commentaire', l.commentaire)
             order by l.date_charge desc nulls last, abs(l.montant) desc)
    from suivi_charges l
    where l.categorie_id = p_categorie and (p_annee is null or l.annee = p_annee)), '[]'::jsonb);
end $$;

revoke all on function public.suivi_charges_vue(), public.suivi_charges_lignes(text, integer) from public, anon;
grant execute on function public.suivi_charges_vue(), public.suivi_charges_lignes(text, integer) to authenticated;

-- 5. Profil : droit d'import -----------------------------------------------------
create or replace function public.suivi_moi()
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'nom', p.nom,
    'fonction', p.fonction,
    'roles', coalesce((select jsonb_agg(r.role order by r.role) from suivi_roles r where r.user_id = p.id), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom, 'activite', s.activite) order by s.nom)
                       from suivi_affectations a join suivi_sites s on s.id = a.site_id
                       where a.user_id = p.id and suivi_a_role('chef_site')), '[]'::jsonb),
    'elevage', jsonb_build_object(
      'gestion', suivi_gere_elevage(),
      'lecture', suivi_voit_elevage(),
      'saisie', suivi_gere_elevage() or exists (
        select 1 from suivi_affectations a where a.user_id = p.id and suivi_saisit_elevage(a.site_id))),
    'stocks', jsonb_build_object(
      'lecture', suivi_voit_stocks(),
      'viande_gestion', suivi_gere_viande(),
      'viande_sortie', suivi_sort_viande()),
    'production', jsonb_build_object(
      'lecture', suivi_voit_production(),
      'objectifs', suivi_fixe_objectifs(),
      'saisie', suivi_saisit_production()),
    'charges', jsonb_build_object('lecture', suivi_voit_charges(), 'import', suivi_importe_charges())
  )
  from suivi_profils p where p.id = auth.uid()
$$;
