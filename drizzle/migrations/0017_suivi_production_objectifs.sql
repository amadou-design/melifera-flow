-- =====================================================================
-- Suivi Projets : objectifs de production (embouche et agriculture)
--
--  * Produits suivis : maïs (t), ensilage (t), bœufs sortis d'embouche
--    (têtes, comptés depuis le registre élevage), lait (L).
--  * Trois niveaux d'objectifs reliés :
--      annuel (toute l'entreprise)
--        → trimestriel (tous sites, ou réparti par site)
--          → mensuel (dans le trimestre, même site que le trimestre).
--    Un niveau ne peut exister que si le niveau au-dessus existe ; retirer
--    un objectif retire aussi ceux qui en dépendent. La somme des niveaux
--    du dessous est comparée au niveau du dessus (reste à répartir).
--  * Réalisé : saisi au fil de l'eau (maïs, ensilage, lait) par le
--    responsable embouche, le chef de site, l'ouvrier du site ou la DG ;
--    bœufs = animaux « boeuf » vendus ou abattus dans le registre.
--  * Droits : la DG fixe l'objectif annuel ; la DG ou le responsable
--    embouche (Maodo) fixent les trimestres et les mois. DG, Présidence,
--    responsable embouche et chefs de site lisent.
--
-- Additif : aucune donnée existante n'est supprimée. Réexécutable.
-- =====================================================================

-- 1. Produits ------------------------------------------------------------
create table if not exists public.suivi_produits (
  id text primary key,
  nom text not null check (btrim(nom) <> ''),
  unite text not null check (btrim(unite) <> ''),
  -- 'saisie' : quantités saisies ; 'registre' : calculé depuis le registre élevage.
  source text not null default 'saisie' check (source in ('saisie', 'registre')),
  ordre integer not null default 100,
  actif boolean not null default true
);
insert into public.suivi_produits (id, nom, unite, source, ordre) values
  ('mais', 'Maïs', 't', 'saisie', 1),
  ('ensilage', 'Ensilage', 't', 'saisie', 2),
  ('boeufs', 'Bœufs (embouche)', 'têtes', 'registre', 3),
  ('lait', 'Lait', 'L', 'saisie', 4)
on conflict (id) do nothing;

-- 2. Objectifs -----------------------------------------------------------
create table if not exists public.suivi_objectifs (
  id uuid primary key default gen_random_uuid(),
  produit_id text not null references public.suivi_produits(id),
  annee integer not null check (annee between 2020 and 2100),
  trimestre smallint check (trimestre between 1 and 4),
  mois smallint check (mois between 1 and 12),
  site_id uuid references public.suivi_sites(id),
  quantite numeric(14,2) not null check (quantite >= 0),
  note text not null default '',
  maj_par uuid references public.suivi_profils(id),
  maj_le timestamptz not null default now(),
  -- Le mois appartient au trimestre ; l'annuel vaut pour toute l'entreprise.
  check (mois is null or trimestre = (mois - 1) / 3 + 1),
  check (trimestre is not null or (mois is null and site_id is null))
);
create unique index if not exists suivi_objectifs_cle_idx on public.suivi_objectifs (
  produit_id, annee, coalesce(trimestre, 0), coalesce(mois, 0),
  coalesce(site_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- 3. Production réalisée (saisies) ----------------------------------------
-- L'identifiant est créé par l'appareil : un renvoi n'est jamais compté deux fois.
create table if not exists public.suivi_production (
  id uuid primary key,
  produit_id text not null references public.suivi_produits(id),
  site_id uuid not null references public.suivi_sites(id),
  date_prod date not null,
  quantite numeric(14,2) not null check (quantite > 0 and quantite <= 10000000),
  note text not null default '',
  auteur_id uuid not null references public.suivi_profils(id),
  saisie_le timestamptz not null default now(),
  annulee_le timestamptz,
  annulee_par uuid references public.suivi_profils(id)
);
create index if not exists suivi_production_date_idx on public.suivi_production (date_prod);

-- 4. Droits ---------------------------------------------------------------
create or replace function public.suivi_voit_production()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or suivi_gere_elevage() or suivi_a_role('chef_site')
$$;

create or replace function public.suivi_fixe_objectifs()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_gere_elevage()
$$;

create or replace function public.suivi_saisit_production()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_gere_elevage() or exists (
    select 1 from suivi_affectations a where a.user_id = auth.uid() and suivi_saisit_elevage(a.site_id))
$$;

alter table public.suivi_produits enable row level security;
alter table public.suivi_objectifs enable row level security;
alter table public.suivi_production enable row level security;
drop policy if exists suivi_produits_lecture on public.suivi_produits;
create policy suivi_produits_lecture on public.suivi_produits for select to authenticated using (true);
drop policy if exists suivi_objectifs_lecture on public.suivi_objectifs;
create policy suivi_objectifs_lecture on public.suivi_objectifs for select to authenticated
  using (suivi_voit_production());
drop policy if exists suivi_production_lecture on public.suivi_production;
create policy suivi_production_lecture on public.suivi_production for select to authenticated
  using (suivi_voit_production() or auteur_id = auth.uid());
-- Écritures : uniquement par les fonctions ci-dessous.
grant select on public.suivi_produits, public.suivi_objectifs, public.suivi_production to authenticated;

-- 5. Lecture : objectifs et réalisé d'une année ---------------------------
create or replace function public.suivi_production_annee(p_annee integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_voit_production() then
    raise exception 'Accès réservé à la Direction, à la Présidence et à l''équipe embouche.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'annee', p_annee,
    'aujourdhui', current_date,
    'droits', jsonb_build_object(
      'objectifs_annuels', suivi_a_role('dg'),
      'objectifs', suivi_fixe_objectifs(),
      'saisie', suivi_saisit_production(),
      'sites', suivi_a_role('dg')),
    'produits', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nom', nom, 'unite', unite, 'source', source) order by ordre)
                          from suivi_produits where actif), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'nom', nom, 'activite', activite) order by nom)
                       from suivi_sites), '[]'::jsonb),
    'objectifs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'produit_id', o.produit_id, 'trimestre', o.trimestre, 'mois', o.mois,
        'site_id', o.site_id, 'quantite', o.quantite, 'note', o.note, 'maj_le', o.maj_le,
        'maj_par', p.nom) order by o.produit_id, o.trimestre nulls first, o.mois nulls first)
       from suivi_objectifs o left join suivi_profils p on p.id = o.maj_par
      where o.annee = p_annee), '[]'::jsonb),
    'realise', coalesce((select jsonb_agg(jsonb_build_object(
        'produit_id', r.produit_id, 'site_id', r.site_id, 'mois', r.mois,
        'quantite', r.quantite, 'saisies', r.saisies, 'derniere', r.derniere))
      from (
        select produit_id, site_id, extract(month from date_prod)::int as mois,
               sum(quantite) as quantite, count(*) as saisies, max(date_prod) as derniere
          from suivi_production
         where annulee_le is null and extract(year from date_prod) = p_annee
         group by 1, 2, 3
        union all
        select 'boeufs', site_id, extract(month from date_sortie)::int,
               count(*), count(*), max(date_sortie)
          from suivi_bovins
         where categorie = 'boeuf' and statut in ('vendu', 'abattu')
           and date_sortie is not null and extract(year from date_sortie) = p_annee
         group by 2, 3
      ) r), '[]'::jsonb)
  );
end $$;

-- 6. Fixer, modifier ou retirer un objectif --------------------------------
-- p_quantite null : retire l'objectif et ceux qui en dépendent.
create or replace function public.suivi_fixer_objectif(
  p_produit text, p_annee integer, p_trimestre integer, p_mois integer, p_site uuid,
  p_quantite numeric, p_note text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
  v_retires integer := 0;
begin
  if p_trimestre is null then
    if not suivi_a_role('dg') then
      raise exception 'Seule la Direction générale fixe l''objectif annuel.' using errcode = '42501';
    end if;
  elsif not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable embouche fixent les objectifs.' using errcode = '42501';
  end if;
  if not exists (select 1 from suivi_produits where id = p_produit) then
    raise exception 'Produit inconnu.';
  end if;
  if p_annee is null or p_annee not between 2020 and 2100 then raise exception 'Année invalide.'; end if;
  if p_trimestre is not null and p_trimestre not between 1 and 4 then raise exception 'Trimestre invalide.'; end if;
  if p_mois is not null and (p_trimestre is null or p_mois not between 1 and 12 or (p_mois - 1) / 3 + 1 <> p_trimestre) then
    raise exception 'Le mois doit appartenir au trimestre.';
  end if;
  if p_trimestre is null and p_site is not null then
    raise exception 'L''objectif annuel vaut pour toute l''entreprise : pas de site.';
  end if;
  if p_site is not null and not exists (select 1 from suivi_sites where id = p_site) then
    raise exception 'Site inconnu.';
  end if;
  if p_quantite is not null and (p_quantite < 0 or p_quantite > 1000000000) then
    raise exception 'Quantité invalide.';
  end if;

  -- Retrait (avec les objectifs qui en dépendent).
  if p_quantite is null then
    with d as (
      delete from suivi_objectifs o
       where o.produit_id = p_produit and o.annee = p_annee
         and (p_trimestre is null
              or (o.trimestre = p_trimestre and (
                    (p_mois is null and o.site_id is not distinct from p_site)
                    or (p_mois is not null and o.mois = p_mois and o.site_id is not distinct from p_site))))
      returning 1)
    select count(*) into v_retires from d;
    return jsonb_build_object('ok', true, 'retires', v_retires);
  end if;

  -- Le niveau du dessus doit exister.
  if p_trimestre is not null and p_mois is null and not exists (
      select 1 from suivi_objectifs where produit_id = p_produit and annee = p_annee and trimestre is null) then
    raise exception 'Fixez d''abord l''objectif annuel de ce produit.';
  end if;
  if p_mois is not null and not exists (
      select 1 from suivi_objectifs where produit_id = p_produit and annee = p_annee
         and trimestre = p_trimestre and mois is null and site_id is not distinct from p_site) then
    raise exception 'Fixez d''abord l''objectif du trimestre pour ce site.';
  end if;
  -- Un trimestre est soit global, soit réparti par site.
  if p_trimestre is not null and p_mois is null and exists (
      select 1 from suivi_objectifs where produit_id = p_produit and annee = p_annee
         and trimestre = p_trimestre and mois is null
         and (case when p_site is null then site_id is not null else site_id is null end)) then
    raise exception '%', case when p_site is null
      then 'Ce trimestre est déjà réparti par site.'
      else 'Ce trimestre a déjà un objectif pour tous les sites : retirez-le avant de répartir par site.' end;
  end if;

  update suivi_objectifs
     set quantite = p_quantite, note = coalesce(p_note, ''), maj_par = auth.uid(), maj_le = now()
   where produit_id = p_produit and annee = p_annee
     and trimestre is not distinct from p_trimestre::smallint and mois is not distinct from p_mois::smallint
     and site_id is not distinct from p_site
  returning id into v_id;
  if v_id is null then
    insert into suivi_objectifs (produit_id, annee, trimestre, mois, site_id, quantite, note, maj_par)
    values (p_produit, p_annee, p_trimestre, p_mois, p_site, p_quantite, coalesce(p_note, ''), auth.uid())
    returning id into v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Répartit à parts égales : l'annuel en 4 trimestres (tous sites), ou un
-- trimestre en 3 mois (même site). Refusé si la répartition existe déjà.
create or replace function public.suivi_repartir_objectif(
  p_produit text, p_annee integer, p_trimestre integer default null, p_site uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_total numeric;
  v_unite text;
  v_n integer;
  v_part numeric;
  v_reste numeric;
  v_dec integer;
  i integer;
begin
  if not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable embouche fixent les objectifs.' using errcode = '42501';
  end if;
  select unite into v_unite from suivi_produits where id = p_produit;
  if v_unite is null then raise exception 'Produit inconnu.'; end if;
  v_dec := case when v_unite = 'têtes' then 0 else 1 end;
  if p_trimestre is null then
    select quantite into v_total from suivi_objectifs
     where produit_id = p_produit and annee = p_annee and trimestre is null;
    if v_total is null then raise exception 'Fixez d''abord l''objectif annuel de ce produit.'; end if;
    if exists (select 1 from suivi_objectifs where produit_id = p_produit and annee = p_annee
                and trimestre is not null and mois is null) then
      raise exception 'Les trimestres ont déjà des objectifs.';
    end if;
    v_n := 4;
  else
    select quantite into v_total from suivi_objectifs
     where produit_id = p_produit and annee = p_annee and trimestre = p_trimestre and mois is null
       and site_id is not distinct from p_site;
    if v_total is null then raise exception 'Fixez d''abord l''objectif du trimestre.'; end if;
    if exists (select 1 from suivi_objectifs where produit_id = p_produit and annee = p_annee
                and trimestre = p_trimestre and mois is not null and site_id is not distinct from p_site) then
      raise exception 'Les mois de ce trimestre ont déjà des objectifs.';
    end if;
    v_n := 3;
  end if;
  v_part := trunc(v_total / v_n, v_dec);
  v_reste := v_total - v_part * (v_n - 1);
  for i in 1..v_n loop
    insert into suivi_objectifs (produit_id, annee, trimestre, mois, site_id, quantite, maj_par)
    values (p_produit, p_annee,
            case when p_trimestre is null then i else p_trimestre end,
            case when p_trimestre is null then null else (p_trimestre - 1) * 3 + i end,
            case when p_trimestre is null then null else p_site end,
            case when i = v_n then v_reste else v_part end,
            auth.uid());
  end loop;
  return jsonb_build_object('ok', true, 'crees', v_n);
end $$;

-- 7. Saisir la production réalisée ------------------------------------------
create or replace function public.suivi_saisir_production(
  p_id uuid, p_produit text, p_site uuid, p_date date, p_quantite numeric, p_note text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_source text; v_inserted uuid;
begin
  if not suivi_saisit_elevage(p_site) then
    raise exception 'Vous ne pouvez pas saisir la production de ce site.' using errcode = '42501';
  end if;
  select source into v_source from suivi_produits where id = p_produit and actif;
  if v_source is null then raise exception 'Produit inconnu.'; end if;
  if v_source <> 'saisie' then
    raise exception 'Ce produit est compté automatiquement depuis le registre élevage.';
  end if;
  if p_date is null or p_date > current_date or p_date < current_date - 400 then
    raise exception 'Date invalide (pas dans le futur, au plus un an en arrière).';
  end if;
  if p_quantite is null or p_quantite <= 0 or p_quantite > 10000000 then
    raise exception 'Quantité invalide.';
  end if;
  insert into suivi_production (id, produit_id, site_id, date_prod, quantite, note, auteur_id)
  values (p_id, p_produit, p_site, p_date, p_quantite, coalesce(p_note, ''), auth.uid())
  on conflict (id) do nothing
  returning id into v_inserted;
  return jsonb_build_object('statut', case when v_inserted is null then 'deja_recue' else 'enregistree' end, 'id', p_id);
end $$;

-- Annule une saisie (son auteur dans les 48 h, ou le responsable embouche / la DG).
create or replace function public.suivi_annuler_production(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare r suivi_production%rowtype;
begin
  select * into r from suivi_production where id = p_id for update;
  if r.id is null then raise exception 'Saisie introuvable.'; end if;
  if r.annulee_le is not null then return jsonb_build_object('ok', true); end if;
  if not (suivi_gere_elevage() or (r.auteur_id = auth.uid() and r.saisie_le > now() - interval '48 hours')) then
    raise exception 'Seul l''auteur (dans les 48 h) ou le responsable embouche peut annuler.' using errcode = '42501';
  end if;
  update suivi_production set annulee_le = now(), annulee_par = auth.uid() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Écran de saisie : sites ouverts à la personne, produits saisis, 40 dernières saisies.
create or replace function public.suivi_production_saisie()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_saisit_production() then
    raise exception 'Saisie de la production non autorisée.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'aujourdhui', current_date,
    'produits', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nom', nom, 'unite', unite) order by ordre)
                          from suivi_produits where actif and source = 'saisie'), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'nom', nom) order by nom)
                       from suivi_sites s where suivi_saisit_elevage(s.id)), '[]'::jsonb),
    'saisies', coalesce((select jsonb_agg(x order by x->>'date' desc, x->>'saisie_le' desc) from (
        select jsonb_build_object(
          'id', p.id, 'produit_id', p.produit_id, 'site', s.nom, 'site_id', p.site_id,
          'date', p.date_prod, 'quantite', p.quantite, 'note', p.note, 'auteur', a.nom,
          'saisie_le', p.saisie_le, 'annulee', p.annulee_le is not null,
          'annulable', p.annulee_le is null and (suivi_gere_elevage()
                        or (p.auteur_id = auth.uid() and p.saisie_le > now() - interval '48 hours'))) as x
          from suivi_production p
          join suivi_sites s on s.id = p.site_id
          left join suivi_profils a on a.id = p.auteur_id
         where suivi_saisit_elevage(p.site_id)
         order by p.date_prod desc, p.saisie_le desc
         limit 40) t), '[]'::jsonb)
  );
end $$;

-- 8. Sites de production (ajoutés par la DG) -------------------------------
create or replace function public.suivi_ajouter_site(p_nom text, p_activite text default 'agriculture')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_base text; v_code text; v_id uuid; i integer := 1;
begin
  if not suivi_a_role('dg') then
    raise exception 'Seule la Direction générale ajoute un site.' using errcode = '42501';
  end if;
  if p_nom is null or btrim(p_nom) = '' then raise exception 'Nom du site obligatoire.'; end if;
  if exists (select 1 from suivi_sites where lower(nom) = lower(btrim(p_nom))) then
    raise exception 'Ce site existe déjà.';
  end if;
  v_base := upper(left(regexp_replace(translate(btrim(p_nom),
              'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucAAAEEEEIIOOUUUC'), '[^A-Za-z0-9]', '', 'g'), 12));
  if v_base = '' then v_base := 'SITE'; end if;
  v_code := v_base;
  while exists (select 1 from suivi_sites where code = v_code) loop
    i := i + 1; v_code := v_base || i;
  end loop;
  insert into suivi_sites (code, nom, activite) values (v_code, btrim(p_nom), coalesce(p_activite, ''))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'code', v_code);
end $$;

-- 9. Qui suis-je : ajoute les droits sur la production ----------------------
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
      'saisie', suivi_saisit_production())
  )
  from suivi_profils p where p.id = auth.uid()
$$;

revoke all on function public.suivi_production_annee(integer), public.suivi_fixer_objectif(text, integer, integer, integer, uuid, numeric, text),
  public.suivi_repartir_objectif(text, integer, integer, uuid), public.suivi_saisir_production(uuid, text, uuid, date, numeric, text),
  public.suivi_annuler_production(uuid), public.suivi_production_saisie(), public.suivi_ajouter_site(text, text)
  from public, anon;
grant execute on function public.suivi_production_annee(integer), public.suivi_fixer_objectif(text, integer, integer, integer, uuid, numeric, text),
  public.suivi_repartir_objectif(text, integer, integer, uuid), public.suivi_saisir_production(uuid, text, uuid, date, numeric, text),
  public.suivi_annuler_production(uuid), public.suivi_production_saisie(), public.suivi_ajouter_site(text, text)
  to authenticated;
