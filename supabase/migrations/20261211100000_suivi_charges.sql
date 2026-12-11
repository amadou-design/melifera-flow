-- =====================================================================
-- Suivi Projets : charges par catégorie (référence : fichier
-- « Classification des charges Melifera 2024-2026 »).
--
--  * suivi_charge_categories : les catégories du fichier, avec leur nature
--    (charge fixe, charge variable, investissement, à vérifier).
--  * suivi_charges : une ligne par écriture de la feuille « Charges
--    classées » (date, pièce, libellé, montant FCFA, site, compte d'origine,
--    remarques). La colonne statut reprend la remarque du fichier :
--      compte            : comptée dans les totaux ;
--      doublon_possible  : comptée, mais signalée (à vérifier) ;
--      nul               : montant nul (sortie d'actif), comptée pour 0 ;
--      report            : report de l'exercice précédent, déjà compté
--                          l'année d'origine : affichée, jamais totalisée.
--    Les 50 doublons exacts signalés par le fichier ne sont pas importés.
--  * Droits : lecture réservée à la CEO (Isseu Cissé, rôle DG) et au
--    Président (Omar Cissé). Vérifié par la base (RLS + contrôle dans les
--    fonctions) : un autre compte ne lit rien, même hors de l'écran.
--    Aucune écriture depuis l'application : les données viennent du
--    fichier, importé par le script 2_.
--
-- Réexécutable.
-- =====================================================================

-- 1. Tables ---------------------------------------------------------------
create table if not exists public.suivi_charge_categories (
  id text primary key,
  libelle text not null unique,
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
  montant numeric(16, 0) not null check (montant >= 0),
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

-- 2. Droit de lecture -------------------------------------------------------
-- DG (Isseu Cissé) ou Président (Omar Cissé) uniquement.
create or replace function public.suivi_voit_charges()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or suivi_est_president()
$$;
revoke all on function public.suivi_voit_charges() from public, anon;
grant execute on function public.suivi_voit_charges() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['suivi_charge_categories', 'suivi_charges'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

drop policy if exists suivi_charge_categories_lecture on public.suivi_charge_categories;
create policy suivi_charge_categories_lecture on public.suivi_charge_categories
  for select to authenticated using (public.suivi_voit_charges());
drop policy if exists suivi_charges_lecture on public.suivi_charges;
create policy suivi_charges_lecture on public.suivi_charges
  for select to authenticated using (public.suivi_voit_charges());

-- 3. Vue Charges ------------------------------------------------------------
-- Catégories, montants par catégorie et par mois (lignes datées et
-- comptées), contrôles (doublons possibles, reports exclus).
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
    'controle', jsonb_build_object(
      'lignes', (select count(*) from suivi_charges),
      'doublons_possibles', (select jsonb_build_object('nb', count(*), 'montant', coalesce(sum(montant), 0))
                               from suivi_charges where statut = 'doublon_possible'),
      'reports', (select jsonb_build_object('nb', count(*), 'montant', coalesce(sum(montant), 0))
                    from suivi_charges where statut = 'report'),
      'sans_date', (select count(*) from suivi_charges where statut <> 'report' and date_charge is null),
      'premiere', (select min(date_charge) from suivi_charges where statut <> 'report'),
      'derniere', (select max(date_charge) from suivi_charges where statut <> 'report'),
      'import', (select max(created_at) from suivi_charges))
  );
end $$;

-- Détail d'une catégorie (toutes les lignes, reports compris, signalés).
create or replace function public.suivi_charges_lignes(p_categorie text, p_annee integer default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
begin
  if not suivi_voit_charges() then
    raise exception 'Les charges sont réservées à la CEO et au Président.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'annee', l.annee, 'date', l.date_charge,
             'piece', l.piece, 'libelle', l.libelle, 'montant', l.montant, 'site', l.site,
             'compte', l.compte_origine, 'statut', l.statut, 'remarque', l.remarque,
             'commentaire', l.commentaire)
             order by l.date_charge desc nulls last, l.montant desc)
    from suivi_charges l
    where l.categorie_id = p_categorie and (p_annee is null or l.annee = p_annee)), '[]'::jsonb);
end $$;

revoke all on function public.suivi_charges_vue(), public.suivi_charges_lignes(text, integer) from public, anon;
grant execute on function public.suivi_charges_vue(), public.suivi_charges_lignes(text, integer) to authenticated;

-- 4. Droits dans le profil (affiche l'onglet Charges) -----------------------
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
    'charges', jsonb_build_object('lecture', suivi_voit_charges())
  )
  from suivi_profils p where p.id = auth.uid()
$$;
