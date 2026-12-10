-- =====================================================================
-- Suivi Projets : sites de production, superficies et objectifs par site
-- et par mois (référence : fichier « production dans différents sites »).
--
--  * Chaque site exploité porte sa superficie (totale, exploitée,
--    disponible), son foncier (propriété ou location) et ses cultures
--    (produit + hectares). « À confirmer » marque les surfaces que la
--    finance (Amoul Goudiaby) doit encore valider.
--  * Produits ajoutés : sorgho, maralfalfa, citron, noix de coco.
--  * Objectifs, nouveau modèle (comme le fichier Excel) :
--      site × produit : « quantité à produire » sur l'année
--        → 12 mois (un mois non fixé reçoit sa part du reste).
--    Les trimestres sont calculés à partir des mois (plus saisis).
--    L'objectif annuel « entreprise » de la DG reste facultatif : il sert
--    de cible et est comparé à la somme des sites.
--  * Droits : la DG et le responsable production (directeur embouche et
--    agriculture) fixent les objectifs des sites, modifient superficies et
--    cultures, ajoutent un site. DG, Présidence, responsable et chefs de
--    site lisent.
--
-- Réexécutable. Les anciens objectifs trimestriels par site deviennent
-- l'objectif annuel du site (somme) ; les objectifs trimestriels ou
-- mensuels « tous sites », qui ne peuvent pas être rattachés à un site,
-- sont retirés (le dernier tableau indique combien).
-- =====================================================================

-- 1. Superficies des sites --------------------------------------------------
alter table public.suivi_sites add column if not exists superficie_ha numeric(10,2)
  check (superficie_ha is null or superficie_ha >= 0);
alter table public.suivi_sites add column if not exists superficie_exploitee_ha numeric(10,2)
  check (superficie_exploitee_ha is null or superficie_exploitee_ha >= 0);
alter table public.suivi_sites add column if not exists superficie_disponible_ha numeric(10,2)
  check (superficie_disponible_ha is null or superficie_disponible_ha >= 0);
alter table public.suivi_sites add column if not exists foncier text not null default ''
  check (foncier in ('', 'propriete', 'location'));
alter table public.suivi_sites add column if not exists superficie_a_confirmer boolean not null default false;
alter table public.suivi_sites add column if not exists note_site text not null default '';
alter table public.suivi_sites add column if not exists ordre integer not null default 100;

-- 2. Produits ---------------------------------------------------------------
insert into public.suivi_produits (id, nom, unite, source, ordre) values
  ('sorgho', 'Sorgho', 't', 'saisie', 2),
  ('maralfalfa', 'Maralfalfa', 't', 'saisie', 4),
  ('citron', 'Citron', 't', 'saisie', 5),
  ('coco', 'Noix de coco', 'noix', 'saisie', 6)
on conflict (id) do nothing;
update public.suivi_produits set ordre = 1 where id = 'mais';
update public.suivi_produits set ordre = 3 where id = 'ensilage';
update public.suivi_produits set ordre = 7 where id = 'boeufs';
update public.suivi_produits set ordre = 8 where id = 'lait';

-- 3. Cultures d'un site -------------------------------------------------------
create table if not exists public.suivi_site_cultures (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.suivi_sites(id) on delete cascade,
  libelle text not null check (btrim(libelle) <> ''),
  -- Produit suivi (null : activité sans produit suivi pour l'instant).
  produit_id text references public.suivi_produits(id),
  superficie_ha numeric(10,2) check (superficie_ha is null or superficie_ha >= 0),
  a_confirmer boolean not null default false,
  note text not null default '',
  ordre integer not null default 100
);
create unique index if not exists suivi_site_cultures_cle_idx
  on public.suivi_site_cultures (site_id, lower(libelle));
create index if not exists suivi_site_cultures_produit_idx on public.suivi_site_cultures (produit_id);
alter table public.suivi_site_cultures enable row level security;
drop policy if exists suivi_site_cultures_lecture on public.suivi_site_cultures;
create policy suivi_site_cultures_lecture on public.suivi_site_cultures for select to authenticated
  using ((select public.suivi_voit_production()));
revoke all on public.suivi_site_cultures from anon;
revoke insert, update, delete, truncate, references, trigger on public.suivi_site_cultures from authenticated;
grant select on public.suivi_site_cultures to authenticated;
grant all on public.suivi_site_cultures to service_role;

-- 4. Sites du fichier de référence (créés ou complétés, jamais dupliqués) ----
do $$
declare
  s record;
  c record;
  v_id uuid;
begin
  create temp table if not exists _sites_ref (code text primary key, id uuid not null) on commit drop;
  delete from _sites_ref;
  for s in
    select * from (values
      ('DIACKSAO1', 'Diacksao 1', array['diacksao 1','diaksao 1','diacksao1'], 'propriete', 2.4, 2.4, null::numeric, false, '', 1),
      ('DIACKSAO2', 'Diacksao 2', array['diacksao 2','diaksao 2','diacksao2'], 'propriete', null, 6, null, true,
        'Superficie à confirmer avec Amoul Goudiaby.', 2),
      ('KAYAR', 'Kayar', array['kayar'], 'propriete', 20, 20, null, true,
        'Moins de 20 ha : superficie exacte à confirmer.', 3),
      ('DJOLOFIRA', 'Djolofira', array['djolofira','jolofira'], 'location', 30, 27, null, false,
        '27 ha exploités sur 30.', 4),
      ('NGAZOBIL', 'Ngazobil', array['ngazobil'], 'location', 40, 37, null, false,
        '37 ha exploités sur 40.', 5),
      ('PODOR', 'Podor', array['podor'], 'location', 32, 32, null, false, '32 ha exploités sur 32.', 6),
      ('KOUNGUEUL', 'Koungueul', array['koungueul','koungheul'], 'propriete', 200, 0, 60, false,
        '200 ha, rien d''exploité pour l''instant ; 60 ha disponibles.', 7),
      ('SANDIARA', 'Sandiara', array['sandiara'], 'propriete', 20, 17, null, true,
        'Aménagement hydro-agricole 12 ha sur 15 ; produit laitier 5 ha (à confirmer).', 8)
    ) as t(code, nom, alias, foncier, totale, exploitee, dispo, a_confirmer, note, ordre)
  loop
    select id into v_id from suivi_sites
     where code = s.code or lower(btrim(nom)) = any (s.alias)
     order by (code = s.code) desc limit 1;
    if v_id is null then
      insert into suivi_sites (code, nom, activite) values (s.code, s.nom, 'agriculture') returning id into v_id;
    end if;
    -- Ne remplace pas une superficie déjà saisie dans l'application.
    update suivi_sites set
      nom = s.nom,
      activite = case when activite = '' then 'agriculture' else activite end,
      foncier = case when foncier = '' then s.foncier else foncier end,
      superficie_ha = coalesce(superficie_ha, s.totale),
      superficie_exploitee_ha = coalesce(superficie_exploitee_ha, s.exploitee),
      superficie_disponible_ha = coalesce(superficie_disponible_ha, s.dispo),
      superficie_a_confirmer = superficie_a_confirmer or s.a_confirmer,
      note_site = case when note_site = '' then s.note else note_site end,
      ordre = s.ordre
    where id = v_id;
    insert into _sites_ref (code, id) values (s.code, v_id) on conflict (code) do update set id = excluded.id;
  end loop;

  for c in
    select * from (values
      ('DIACKSAO1', 'Sorgho', 'sorgho', 2.4, false, '', 1),
      ('DIACKSAO2', 'Citron', 'citron', 6, true, 'À confirmer avec Amoul Goudiaby.', 1),
      ('DIACKSAO2', 'Cocotier', 'coco', null, false, 'Superficie à préciser.', 2),
      ('DIACKSAO2', 'Maralfalfa', 'maralfalfa', null, false, 'Superficie à préciser.', 3),
      ('KAYAR', 'Citron', 'citron', 20, true, 'Moins de 20 ha.', 1),
      ('KAYAR', 'Cocotier', 'coco', null, false, 'Superficie à préciser.', 2),
      ('DJOLOFIRA', 'Sorgho', 'sorgho', 27, false, '27 ha exploités sur 30.', 1),
      ('NGAZOBIL', 'Sorgho', 'sorgho', 37, false, '37 ha exploités sur 40.', 1),
      ('PODOR', 'Maïs', 'mais', 32, false, '', 1),
      ('SANDIARA', 'Aménagement hydro-agricole', null, 12, false, '12 ha sur 15 ; production à préciser.', 1),
      ('SANDIARA', 'Produit laitier', 'lait', 5, true, 'À confirmer avec Amoul Goudiaby.', 2)
    ) as t(code, libelle, produit, ha, a_confirmer, note, ordre)
  loop
    insert into suivi_site_cultures (site_id, libelle, produit_id, superficie_ha, a_confirmer, note, ordre)
    select id, c.libelle, c.produit, c.ha, c.a_confirmer, c.note, c.ordre from _sites_ref where code = c.code
    on conflict (site_id, lower(libelle)) do nothing;
  end loop;

  -- Les bœufs d'embouche sont comptés sur le site de la ferme (registre).
  insert into suivi_site_cultures (site_id, libelle, produit_id, ordre)
  select id, 'Embouche bovine', 'boeufs', 1 from suivi_sites where code = 'FERME'
  on conflict (site_id, lower(libelle)) do nothing;
end $$;

-- 5. Objectifs : passage au modèle site × mois ------------------------------
do $$
declare
  v_conv integer;
  v_trim integer;
  v_glob integer;
  r record;
begin
  -- Trimestres par site → objectif annuel du site (s'il n'existe pas).
  with q as (
    select produit_id, annee, site_id, sum(quantite) as total,
           (array_agg(maj_par order by maj_le desc))[1] as par
      from suivi_objectifs
     where trimestre is not null and mois is null and site_id is not null
     group by 1, 2, 3),
  ins as (
    insert into suivi_objectifs (produit_id, annee, trimestre, mois, site_id, quantite, note, maj_par)
    select q.produit_id, q.annee, null, null, q.site_id, q.total, 'Somme des anciens trimestres', q.par
      from q
     where not exists (select 1 from suivi_objectifs o where o.produit_id = q.produit_id and o.annee = q.annee
                          and o.trimestre is null and o.site_id = q.site_id)
    returning 1)
  select count(*) into v_conv from ins;
  with d as (delete from suivi_objectifs where trimestre is not null and mois is null returning 1)
  select count(*) into v_trim from d;
  with d as (delete from suivi_objectifs where mois is not null and site_id is null returning 1)
  select count(*) into v_glob from d;
  raise notice 'Objectifs : % annuels de site créés, % trimestres retirés, % mois « tous sites » retirés',
    v_conv, v_trim, v_glob;

  -- L'ancienne règle (« l'annuel n'a pas de site ») est remplacée.
  for r in
    select conname from pg_constraint
     where conrelid = 'public.suivi_objectifs'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%trimestre IS NOT NULL%'
  loop
    execute format('alter table public.suivi_objectifs drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.suivi_objectifs drop constraint if exists suivi_objectifs_niveaux_check;
alter table public.suivi_objectifs add constraint suivi_objectifs_niveaux_check check (
  (trimestre is null and mois is null)                     -- annuel (entreprise ou site)
  or (mois is not null and site_id is not null));          -- mois d'un site

-- 6. Lecture : objectifs, réalisé, sites et cultures d'une année -------------
create or replace function public.suivi_production_annee(p_annee integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_voit_production() then
    raise exception 'Accès réservé à la Direction, à la Présidence et à l''équipe production.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'annee', p_annee,
    'aujourdhui', current_date,
    'droits', jsonb_build_object(
      'objectifs_annuels', suivi_a_role('dg'),
      'objectifs', suivi_fixe_objectifs(),
      'saisie', suivi_saisit_production(),
      'sites', suivi_fixe_objectifs()),
    'produits', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nom', nom, 'unite', unite, 'source', source) order by ordre)
                          from suivi_produits where actif), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'code', s.code, 'nom', s.nom, 'activite', s.activite,
        'superficie_ha', s.superficie_ha, 'superficie_exploitee_ha', s.superficie_exploitee_ha,
        'superficie_disponible_ha', s.superficie_disponible_ha, 'foncier', s.foncier,
        'a_confirmer', s.superficie_a_confirmer, 'note', s.note_site,
        'cultures', coalesce((select jsonb_agg(jsonb_build_object(
            'id', c.id, 'libelle', c.libelle, 'produit_id', c.produit_id, 'superficie_ha', c.superficie_ha,
            'a_confirmer', c.a_confirmer, 'note', c.note) order by c.ordre, c.libelle)
          from suivi_site_cultures c where c.site_id = s.id), '[]'::jsonb))
        order by s.ordre, s.nom)
      from suivi_sites s), '[]'::jsonb),
    'objectifs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'produit_id', o.produit_id, 'trimestre', o.trimestre, 'mois', o.mois,
        'site_id', o.site_id, 'quantite', o.quantite, 'note', o.note, 'maj_le', o.maj_le,
        'maj_par', p.nom) order by o.produit_id, o.site_id nulls first, o.mois nulls first)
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

-- 7. Fixer, modifier ou retirer un objectif ------------------------------------
--  * p_site null, p_mois null : cible annuelle de l'entreprise (DG).
--  * p_site, p_mois null : quantité à produire du site sur l'année.
--  * p_site, p_mois : objectif du mois pour le site.
--  p_trimestre est ignoré (calculé depuis le mois). p_quantite null retire
--  l'objectif ; retirer l'annuel d'un site retire aussi ses mois.
create or replace function public.suivi_fixer_objectif(
  p_produit text, p_annee integer, p_trimestre integer, p_mois integer, p_site uuid,
  p_quantite numeric, p_note text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
  v_retires integer := 0;
  v_t smallint;
begin
  if p_site is null then
    if p_mois is not null then
      raise exception 'Un objectif mensuel se fixe pour un site.';
    end if;
    if not suivi_a_role('dg') then
      raise exception 'Seule la Direction générale fixe la cible annuelle de l''entreprise.' using errcode = '42501';
    end if;
  elsif not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable production fixent les objectifs.' using errcode = '42501';
  end if;
  if not exists (select 1 from suivi_produits where id = p_produit) then
    raise exception 'Produit inconnu.';
  end if;
  if p_annee is null or p_annee not between 2020 and 2100 then raise exception 'Année invalide.'; end if;
  if p_mois is not null and p_mois not between 1 and 12 then raise exception 'Mois invalide.'; end if;
  if p_site is not null and not exists (select 1 from suivi_sites where id = p_site) then
    raise exception 'Site inconnu.';
  end if;
  if p_quantite is not null and (p_quantite < 0 or p_quantite > 1000000000) then
    raise exception 'Quantité invalide.';
  end if;
  v_t := case when p_mois is null then null else (p_mois - 1) / 3 + 1 end;

  if p_quantite is null then
    with d as (
      delete from suivi_objectifs o
       where o.produit_id = p_produit and o.annee = p_annee
         and o.site_id is not distinct from p_site
         and (p_mois is null and (p_site is not null or o.mois is null) or o.mois = p_mois)
      returning 1)
    select count(*) into v_retires from d;
    return jsonb_build_object('ok', true, 'retires', v_retires);
  end if;

  update suivi_objectifs
     set quantite = p_quantite, note = coalesce(p_note, ''), maj_par = auth.uid(), maj_le = now()
   where produit_id = p_produit and annee = p_annee
     and mois is not distinct from p_mois::smallint and site_id is not distinct from p_site
  returning id into v_id;
  if v_id is null then
    insert into suivi_objectifs (produit_id, annee, trimestre, mois, site_id, quantite, note, maj_par)
    values (p_produit, p_annee, v_t, p_mois, p_site, p_quantite, coalesce(p_note, ''), auth.uid())
    returning id into v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Enregistre d'un coup la ligne d'un site pour un produit (comme une ligne du
-- fichier Excel) : quantité à produire sur l'année et objectifs des 12 mois.
-- p_mois : 12 valeurs, null = mois non fixé (reçoit sa part du reste).
-- p_annuel null : l'année vaut la somme des mois. Tout null : ligne retirée.
create or replace function public.suivi_fixer_plan_site(
  p_produit text, p_annee integer, p_site uuid, p_annuel numeric, p_mois numeric[], p_note text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_mois numeric[] := coalesce(p_mois, array_fill(null::numeric, array[12]));
  v_somme numeric := 0;
  v_fixes integer := 0;
  v_annuel numeric;
  i integer;
begin
  if not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable production fixent les objectifs.' using errcode = '42501';
  end if;
  if p_site is null or not exists (select 1 from suivi_sites where id = p_site) then
    raise exception 'Site inconnu.';
  end if;
  if not exists (select 1 from suivi_produits where id = p_produit) then
    raise exception 'Produit inconnu.';
  end if;
  if p_annee is null or p_annee not between 2020 and 2100 then raise exception 'Année invalide.'; end if;
  if coalesce(array_length(v_mois, 1), 0) <> 12 then raise exception 'Il faut 12 mois.'; end if;
  for i in 1..12 loop
    if v_mois[i] is not null then
      if v_mois[i] < 0 or v_mois[i] > 1000000000 then raise exception 'Quantité invalide (mois %).', i; end if;
      v_somme := v_somme + v_mois[i];
      v_fixes := v_fixes + 1;
    end if;
  end loop;
  if p_annuel is not null and (p_annuel < 0 or p_annuel > 1000000000) then
    raise exception 'Quantité annuelle invalide.';
  end if;
  v_annuel := coalesce(p_annuel, case when v_fixes > 0 then v_somme end);
  if v_annuel is not null and v_somme > v_annuel + 0.005 then
    raise exception 'Les mois (%) dépassent la quantité à produire sur l''année (%).', v_somme, v_annuel;
  end if;
  if v_annuel is not null and v_fixes = 12 and abs(v_somme - v_annuel) > 0.005 then
    raise exception 'Les 12 mois (%) doivent faire la quantité de l''année (%).', v_somme, v_annuel;
  end if;

  delete from suivi_objectifs where produit_id = p_produit and annee = p_annee and site_id = p_site;
  if v_annuel is null then
    return jsonb_build_object('ok', true, 'retire', true);
  end if;
  insert into suivi_objectifs (produit_id, annee, trimestre, mois, site_id, quantite, note, maj_par)
  values (p_produit, p_annee, null, null, p_site, v_annuel, coalesce(p_note, ''), auth.uid());
  for i in 1..12 loop
    if v_mois[i] is not null then
      insert into suivi_objectifs (produit_id, annee, trimestre, mois, site_id, quantite, note, maj_par)
      values (p_produit, p_annee, (i - 1) / 3 + 1, i, p_site, v_mois[i], coalesce(p_note, ''), auth.uid());
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'annuel', v_annuel, 'mois_fixes', v_fixes);
end $$;

-- L'ancienne répartition annuel → trimestres n'a plus d'objet.
drop function if exists public.suivi_repartir_objectif(text, integer, integer, uuid);

-- 8. Sites : ajout, superficies, cultures ---------------------------------------
create or replace function public.suivi_ajouter_site(p_nom text, p_activite text default 'agriculture')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_base text; v_code text; v_id uuid; i integer := 1;
begin
  if not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable production ajoutent un site.' using errcode = '42501';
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

create or replace function public.suivi_modifier_site(
  p_site uuid, p_superficie numeric, p_exploitee numeric, p_disponible numeric,
  p_foncier text, p_a_confirmer boolean, p_note text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable production modifient un site.' using errcode = '42501';
  end if;
  if not exists (select 1 from suivi_sites where id = p_site) then raise exception 'Site inconnu.'; end if;
  if coalesce(p_superficie, 0) < 0 or coalesce(p_exploitee, 0) < 0 or coalesce(p_disponible, 0) < 0 then
    raise exception 'Superficie invalide.';
  end if;
  if p_superficie is not null and p_exploitee is not null and p_exploitee > p_superficie then
    raise exception 'La surface exploitée dépasse la superficie du site.';
  end if;
  if coalesce(p_foncier, '') not in ('', 'propriete', 'location') then raise exception 'Foncier invalide.'; end if;
  update suivi_sites set superficie_ha = p_superficie, superficie_exploitee_ha = p_exploitee,
         superficie_disponible_ha = p_disponible, foncier = coalesce(p_foncier, ''),
         superficie_a_confirmer = coalesce(p_a_confirmer, false), note_site = coalesce(p_note, '')
   where id = p_site;
  return jsonb_build_object('ok', true);
end $$;

-- p_id null : nouvelle culture. Sinon modification.
create or replace function public.suivi_enregistrer_culture(
  p_id uuid, p_site uuid, p_libelle text, p_produit text, p_superficie numeric,
  p_a_confirmer boolean default false, p_note text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  if not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable production modifient les cultures.' using errcode = '42501';
  end if;
  if p_libelle is null or btrim(p_libelle) = '' then raise exception 'Nom de la culture obligatoire.'; end if;
  if p_produit is not null and not exists (select 1 from suivi_produits where id = p_produit) then
    raise exception 'Produit inconnu.';
  end if;
  if p_superficie is not null and p_superficie < 0 then raise exception 'Superficie invalide.'; end if;
  if p_id is null then
    if not exists (select 1 from suivi_sites where id = p_site) then raise exception 'Site inconnu.'; end if;
    if exists (select 1 from suivi_site_cultures where site_id = p_site and lower(libelle) = lower(btrim(p_libelle))) then
      raise exception 'Cette culture existe déjà sur ce site.';
    end if;
    insert into suivi_site_cultures (site_id, libelle, produit_id, superficie_ha, a_confirmer, note, ordre)
    values (p_site, btrim(p_libelle), p_produit, p_superficie, coalesce(p_a_confirmer, false), coalesce(p_note, ''),
            coalesce((select max(ordre) + 1 from suivi_site_cultures where site_id = p_site), 1))
    returning id into v_id;
  else
    update suivi_site_cultures set libelle = btrim(p_libelle), produit_id = p_produit, superficie_ha = p_superficie,
           a_confirmer = coalesce(p_a_confirmer, false), note = coalesce(p_note, '')
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'Culture introuvable.'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.suivi_retirer_culture(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable production modifient les cultures.' using errcode = '42501';
  end if;
  delete from suivi_site_cultures where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.suivi_production_annee(integer),
  public.suivi_fixer_objectif(text, integer, integer, integer, uuid, numeric, text),
  public.suivi_fixer_plan_site(text, integer, uuid, numeric, numeric[], text),
  public.suivi_ajouter_site(text, text),
  public.suivi_modifier_site(uuid, numeric, numeric, numeric, text, boolean, text),
  public.suivi_enregistrer_culture(uuid, uuid, text, text, numeric, boolean, text),
  public.suivi_retirer_culture(uuid)
  from public, anon;
grant execute on function public.suivi_production_annee(integer),
  public.suivi_fixer_objectif(text, integer, integer, integer, uuid, numeric, text),
  public.suivi_fixer_plan_site(text, integer, uuid, numeric, numeric[], text),
  public.suivi_ajouter_site(text, text),
  public.suivi_modifier_site(uuid, numeric, numeric, numeric, text, boolean, text),
  public.suivi_enregistrer_culture(uuid, uuid, text, text, numeric, boolean, text),
  public.suivi_retirer_culture(uuid)
  to authenticated;

-- Contrôle : sites, superficies et cultures après application.
select s.nom as site, s.foncier, s.superficie_ha as totale_ha, s.superficie_exploitee_ha as exploitee_ha,
       s.superficie_a_confirmer as a_confirmer,
       (select string_agg(c.libelle || coalesce(' ' || c.superficie_ha || ' ha', ''), ', ' order by c.ordre)
          from public.suivi_site_cultures c where c.site_id = s.id) as cultures
  from public.suivi_sites s order by s.ordre, s.nom;