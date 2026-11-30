-- =====================================================================
-- Suivi Projets : élevage bovin (registre, alimentation, pesées, croissance)
--
--  * Registre des animaux : vaches laitières, bœufs d'embouche, veaux
--    (boucle, nom, race, sexe, enclos, entrée, sortie).
--  * Saisie de l'aliment donné, par animal ou par enclos (réparti à parts
--    égales entre les animaux présents au moment de la saisie). Comme les
--    pesées, chaque saisie porte un identifiant créé par la tablette : un
--    renvoi après une coupure réseau n'est jamais compté deux fois.
--  * Rôle « Ouvrier (saisie) » : saisit l'aliment et les pesées de son site,
--    rien d'autre. Le responsable embouche (Maodo) et la DG gèrent le
--    registre, les enclos, les aliments et la liste des ouvriers.
--  * Fiche par animal et synthèse par catégorie pour la DG et le Président :
--    consommation journalière, gain de poids entre pesées (GMQ), indice de
--    consommation, courbes.
--
-- Additif : aucune donnée existante n'est supprimée. Réexécutable.
-- Le nouveau rôle n'est comparé qu'en texte (role::text = 'ouvrier') : la
-- migration peut donc s'appliquer en une seule fois, dans une transaction.
-- =====================================================================

alter type public.suivi_role add value if not exists 'ouvrier';

-- 1. Registre des animaux -----------------------------------------------
alter table public.suivi_bovins add column if not exists nom text not null default '';
alter table public.suivi_bovins add column if not exists race text not null default '';
alter table public.suivi_bovins add column if not exists sexe text not null default '';
alter table public.suivi_bovins add column if not exists date_naissance date;
alter table public.suivi_bovins add column if not exists statut text not null default 'present';
alter table public.suivi_bovins add column if not exists date_sortie date;
alter table public.suivi_bovins add column if not exists note text not null default '';
alter table public.suivi_bovins add column if not exists cree_le timestamptz not null default now();

-- Catégories : 'boeuf' (bœuf d'embouche, valeur déjà utilisée), 'vache_laitiere', 'veau'.
update public.suivi_bovins set categorie = 'boeuf'
  where categorie not in ('boeuf', 'vache_laitiere', 'veau');
alter table public.suivi_bovins alter column categorie set default 'boeuf';
alter table public.suivi_bovins drop constraint if exists suivi_bovins_categorie_check;
alter table public.suivi_bovins add constraint suivi_bovins_categorie_check
  check (categorie in ('boeuf', 'vache_laitiere', 'veau'));
alter table public.suivi_bovins drop constraint if exists suivi_bovins_statut_check;
alter table public.suivi_bovins add constraint suivi_bovins_statut_check
  check (statut in ('present', 'vendu', 'abattu', 'mort'));
alter table public.suivi_bovins drop constraint if exists suivi_bovins_sexe_check;
alter table public.suivi_bovins add constraint suivi_bovins_sexe_check
  check (sexe in ('', 'M', 'F'));

-- Site de la ferme (créé seulement s'il n'existe pas encore).
insert into public.suivi_sites (code, nom, activite)
values ('FERME', 'Ferme Melifera', 'embouche')
on conflict (code) do nothing;

-- 2. Aliments, ouvriers, distributions ----------------------------------
create table if not exists public.suivi_aliments (
  id text primary key,
  nom text not null check (btrim(nom) <> ''),
  ordre integer not null default 100,
  actif boolean not null default true
);
insert into public.suivi_aliments (id, nom, ordre) values
  ('maralfalfa', 'Maralfalfa (fourrage vert)', 1),
  ('foin', 'Foin', 2),
  ('paille', 'Paille', 3),
  ('ensilage', 'Ensilage', 4),
  ('concentre', 'Aliment concentré (bétail)', 5),
  ('tourteau', 'Tourteau d''arachide', 6),
  ('son', 'Son (blé, mil, riz)', 7),
  ('coton', 'Graines de coton', 8),
  ('lait', 'Lait (veaux)', 9),
  ('autre', 'Autre', 99)
on conflict (id) do nothing;

-- Noms des ouvriers (sans compte) : choisis dans « Donné par ».
create table if not exists public.suivi_ouvriers (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.suivi_sites(id) on delete cascade,
  nom text not null check (btrim(nom) <> ''),
  actif boolean not null default true,
  unique (site_id, nom)
);

create table if not exists public.suivi_rations (
  id uuid primary key,
  site_id uuid not null references public.suivi_sites(id),
  bovin_id uuid references public.suivi_bovins(id),
  lot_id uuid references public.suivi_lots(id),
  aliment_id text not null references public.suivi_aliments(id),
  quantite_kg numeric(7,1) not null check (quantite_kg > 0 and quantite_kg <= 5000),
  date_ration date not null,
  moment text not null default '' check (moment in ('', 'matin', 'midi', 'soir')),
  donne_par text not null default '',
  -- Animaux qui se partagent la quantité (fixé par la base à la saisie).
  repartie_sur uuid[] not null,
  auteur_id uuid not null references public.suivi_profils(id),
  saisie_le timestamptz not null default now(),
  recue_le timestamptz not null default now(),
  annulee_le timestamptz,
  annulee_par uuid references public.suivi_profils(id),
  check (num_nonnulls(bovin_id, lot_id) = 1),
  check (cardinality(repartie_sur) >= 1)
);
create index if not exists suivi_rations_site_date_idx on public.suivi_rations (site_id, date_ration desc);
create index if not exists suivi_rations_bovin_idx on public.suivi_rations (bovin_id);
create index if not exists suivi_rations_repartie_idx on public.suivi_rations using gin (repartie_sur);

-- 3. Droits ---------------------------------------------------------------
create or replace function public.suivi_est_ouvrier_de(p_site uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from suivi_roles where user_id = auth.uid() and role::text = 'ouvrier')
     and exists (select 1 from suivi_affectations where user_id = auth.uid() and site_id = p_site)
$$;

-- Gère l'élevage (registre, enclos, aliments, ouvriers) : DG ou directeur
-- responsable de l'activité embouche.
create or replace function public.suivi_gere_elevage()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or (
    suivi_a_role('directeur')
    and exists (select 1 from suivi_profils where id = auth.uid() and 'embouche' = any (activites)))
$$;

-- Peut saisir l'aliment et les pesées sur ce site.
create or replace function public.suivi_saisit_elevage(p_site uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_gere_elevage() or suivi_est_chef_de(p_site) or suivi_est_ouvrier_de(p_site)
$$;

-- Lit les tableaux de bord de l'élevage (tous sites).
create or replace function public.suivi_voit_elevage()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or suivi_gere_elevage()
$$;

create or replace function public.suivi_voit_lot(p_lot uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or exists (
    select 1 from suivi_lots l
    where l.id = p_lot
      and (suivi_est_chef_de(l.site_id) or suivi_saisit_elevage(l.site_id)
           or (l.chantier_id is not null and suivi_dirige(l.chantier_id)))
  )
$$;

create or replace function public.suivi_voit_bovin(p_bovin uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or exists (
    select 1 from suivi_bovins b
    left join suivi_lots l on l.id = b.lot_id
    where b.id = p_bovin
      and (suivi_est_chef_de(b.site_id) or suivi_saisit_elevage(b.site_id)
           or (l.chantier_id is not null and suivi_dirige(l.chantier_id)))
  )
$$;

create or replace function public.suivi_voit_site(p_site uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout()
      or suivi_est_chef_de(p_site)
      or suivi_saisit_elevage(p_site)
      or exists (select 1 from suivi_chantier_sites cs where cs.site_id = p_site and suivi_dirige(cs.chantier_id))
      or exists (select 1 from suivi_lots l where l.site_id = p_site and l.chantier_id is not null and suivi_dirige(l.chantier_id))
$$;

revoke all on function public.suivi_est_ouvrier_de(uuid), public.suivi_gere_elevage(),
  public.suivi_saisit_elevage(uuid), public.suivi_voit_elevage() from public, anon;
grant execute on function public.suivi_est_ouvrier_de(uuid), public.suivi_gere_elevage(),
  public.suivi_saisit_elevage(uuid), public.suivi_voit_elevage() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['suivi_aliments', 'suivi_ouvriers', 'suivi_rations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

drop policy if exists suivi_aliments_lecture on public.suivi_aliments;
create policy suivi_aliments_lecture on public.suivi_aliments for select to authenticated using (true);
drop policy if exists suivi_ouvriers_lecture on public.suivi_ouvriers;
create policy suivi_ouvriers_lecture on public.suivi_ouvriers for select to authenticated
  using (public.suivi_voit_site(site_id));
drop policy if exists suivi_rations_lecture on public.suivi_rations;
create policy suivi_rations_lecture on public.suivi_rations for select to authenticated
  using (public.suivi_voit_elevage() or public.suivi_saisit_elevage(site_id));

-- Pesées : les ouvriers et le responsable embouche peuvent aussi peser.
drop policy if exists suivi_pesees_saisie on public.suivi_pesees;
create policy suivi_pesees_saisie on public.suivi_pesees for insert to authenticated
  with check (auteur_id = auth.uid() and public.suivi_saisit_elevage(site_id));

-- L'invitation peut porter le rôle ouvrier.
alter table public.suivi_invitations drop constraint if exists suivi_invitations_roles_check;
alter table public.suivi_invitations add constraint suivi_invitations_roles_check
  check (roles <@ array['chef_site', 'directeur', 'dg', 'president', 'ouvrier']::text[]);

-- 4. Gardes ---------------------------------------------------------------
-- Une distribution ne se modifie pas et ne se supprime pas ; elle peut
-- seulement être annulée (erreur de saisie), ce qui la retire des calculs.
create or replace function public.suivi_rations_garde() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Une distribution enregistrée ne se supprime pas : annulez-la.';
  end if;
  if tg_op = 'UPDATE' then
    if old.annulee_le is not null
       or (to_jsonb(new) - 'annulee_le' - 'annulee_par') is distinct from (to_jsonb(old) - 'annulee_le' - 'annulee_par') then
      raise exception 'Une distribution enregistrée ne se modifie pas.';
    end if;
    return new;
  end if;
  if new.date_ration > current_date + 1 then
    raise exception 'La date ne peut pas être dans le futur.';
  end if;
  if new.date_ration < current_date - 60 then
    raise exception 'La date a plus de 60 jours : vérifiez la saisie.';
  end if;
  if auth.uid() is not null then new.auteur_id := auth.uid(); end if;
  new.recue_le := now();
  if new.saisie_le is null or new.saisie_le > now() + interval '5 minutes' then new.saisie_le := now(); end if;
  return new;
end $$;
drop trigger if exists suivi_rations_garde on public.suivi_rations;
create trigger suivi_rations_garde before insert or update or delete on public.suivi_rations
  for each row execute function public.suivi_rations_garde();

-- 5. Qui suis-je : ajoute les droits élevage -------------------------------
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
        select 1 from suivi_affectations a where a.user_id = p.id and suivi_saisit_elevage(a.site_id)))
  )
  from suivi_profils p where p.id = auth.uid()
$$;

-- 6. Saisie ---------------------------------------------------------------
-- Données de la tablette pour un site (gardées sur l'appareil hors connexion).
create or replace function public.suivi_elevage_saisie(p_site uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_sites jsonb; v_site uuid := p_site;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom, 'tetes', x.n)
           order by x.n desc, s.nom), '[]'::jsonb)
    into v_sites
    from suivi_sites s
    cross join lateral (select count(*) n from suivi_bovins b where b.site_id = s.id and b.statut = 'present') x
    where suivi_saisit_elevage(s.id) and (x.n > 0 or s.code = 'FERME' or not suivi_gere_elevage());
  if jsonb_array_length(v_sites) = 0 then
    raise exception 'Vous n''avez pas accès à la saisie de l''élevage.' using errcode = '42501';
  end if;
  if v_site is null then v_site := (v_sites->0->>'id')::uuid; end if;
  if not suivi_saisit_elevage(v_site) then
    raise exception 'Site non autorisé.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sites', v_sites,
    'site', (select jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom) from suivi_sites s where s.id = v_site),
    'gestion', suivi_gere_elevage(),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom) order by a.ordre, a.nom)
                 from suivi_aliments a where a.actif), '[]'::jsonb),
    'ouvriers', coalesce((select jsonb_agg(o.nom order by o.nom) from suivi_ouvriers o where o.site_id = v_site and o.actif), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'libelle', l.libelle, 'tetes', x.n) order by l.code)
             from suivi_lots l cross join lateral (
               select count(*) n from suivi_bovins b where b.lot_id = l.id and b.statut = 'present') x
             where l.site_id = v_site), '[]'::jsonb),
    'bovins', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'boucle', b.boucle, 'nom', b.nom, 'categorie', b.categorie,
              'lot', l.code, 'lot_id', b.lot_id, 'dernier_poids', coalesce(dp.poids_kg, b.poids_entree_kg),
              'derniere_date', coalesce(dp.date_pesee, b.date_entree),
              'source', case when dp.id is null then 'entrée' else 'pesée' end) order by b.boucle)
             from suivi_bovins b
             left join suivi_lots l on l.id = b.lot_id
             left join lateral (select p.* from suivi_pesees p where p.bovin_id = b.id order by p.date_pesee desc, p.recue_le desc limit 1) dp on true
             where b.site_id = v_site and b.statut = 'present'), '[]'::jsonb),
    'aujourdhui', coalesce((select jsonb_agg(x order by x->>'recue_le' desc) from (
              select jsonb_build_object('id', r.id, 'type', 'ration', 'cible', coalesce(b.boucle, 'Enclos ' || l.code),
                     'detail', a.nom || ' · ' || r.quantite_kg || ' kg', 'par', nullif(r.donne_par, ''), 'auteur', pr.nom,
                     'recue_le', r.recue_le, 'annulee', r.annulee_le is not null,
                     'annulable', r.annulee_le is null and (r.auteur_id = auth.uid() or suivi_gere_elevage())) x
              from suivi_rations r
              join suivi_aliments a on a.id = r.aliment_id
              join suivi_profils pr on pr.id = r.auteur_id
              left join suivi_bovins b on b.id = r.bovin_id
              left join suivi_lots l on l.id = r.lot_id
              where r.site_id = v_site and r.date_ration = current_date
              union all
              select jsonb_build_object('id', p.id, 'type', 'pesee', 'cible', b.boucle, 'detail', p.poids_kg || ' kg',
                     'par', null, 'auteur', pr.nom, 'recue_le', p.recue_le, 'annulee', false, 'annulable', false)
              from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id join suivi_profils pr on pr.id = p.auteur_id
              where p.site_id = v_site and p.date_pesee = current_date) t), '[]'::jsonb)
  );
end $$;

-- Enregistre une distribution d'aliment. Idempotent (même id = même saisie).
create or replace function public.suivi_enregistrer_ration(
  p_id uuid, p_site uuid, p_boucle text, p_lot uuid, p_aliment text, p_quantite numeric,
  p_date date, p_moment text default '', p_donne_par text default '', p_saisie_le timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_bovin uuid; v_boucle text := upper(btrim(coalesce(p_boucle, ''))); v_animaux uuid[]; v_inserted uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if not suivi_saisit_elevage(p_site) then
    raise exception 'Vous ne pouvez pas saisir l''aliment sur ce site.' using errcode = '42501';
  end if;
  if exists (select 1 from suivi_rations where id = p_id) then
    return jsonb_build_object('statut', 'deja_recue', 'id', p_id);
  end if;
  if (v_boucle = '') = (p_lot is null) then
    raise exception 'Choisissez un animal ou un enclos.';
  end if;
  if v_boucle <> '' then
    select id into v_bovin from suivi_bovins where site_id = p_site and boucle = v_boucle and statut = 'present';
    if v_bovin is null then raise exception 'Aucun animal % présent sur ce site. Vérifiez le numéro.', v_boucle; end if;
    v_animaux := array[v_bovin];
  else
    if not exists (select 1 from suivi_lots where id = p_lot and site_id = p_site) then
      raise exception 'Cet enclos n''est pas sur ce site.';
    end if;
    select array_agg(id order by boucle) into v_animaux from suivi_bovins where lot_id = p_lot and statut = 'present';
    if v_animaux is null then raise exception 'Aucun animal dans cet enclos.'; end if;
  end if;
  if not exists (select 1 from suivi_aliments where id = p_aliment) then
    raise exception 'Aliment inconnu.';
  end if;
  if p_quantite is null or p_quantite <= 0 or p_quantite > 5000 then
    raise exception 'La quantité doit être comprise entre 0,1 et 5 000 kg.';
  end if;
  if p_date is null then raise exception 'Indiquez la date.'; end if;
  insert into suivi_rations (id, site_id, bovin_id, lot_id, aliment_id, quantite_kg, date_ration, moment,
                             donne_par, repartie_sur, auteur_id, saisie_le)
  values (p_id, p_site, v_bovin, case when v_bovin is null then p_lot end, p_aliment, round(p_quantite, 1), p_date,
          coalesce(nullif(p_moment, ''), ''), left(btrim(coalesce(p_donne_par, '')), 80), v_animaux, auth.uid(),
          coalesce(p_saisie_le, now()))
  on conflict (id) do nothing
  returning id into v_inserted;
  return jsonb_build_object('statut', case when v_inserted is null then 'deja_recue' else 'enregistree' end,
                            'id', p_id, 'animaux', cardinality(v_animaux));
end $$;

-- Annule une distribution saisie par erreur (son auteur dans les 48 h, ou le gestionnaire).
create or replace function public.suivi_annuler_ration(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare r suivi_rations%rowtype;
begin
  select * into r from suivi_rations where id = p_id for update;
  if r.id is null then raise exception 'Distribution introuvable.'; end if;
  if r.annulee_le is not null then return jsonb_build_object('ok', true); end if;
  if not (suivi_gere_elevage() or (r.auteur_id = auth.uid() and r.recue_le > now() - interval '48 hours')) then
    raise exception 'Seul l''auteur (dans les 48 h) ou le responsable de l''élevage peut annuler.' using errcode = '42501';
  end if;
  update suivi_rations set annulee_le = now(), annulee_par = auth.uid() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Pesée : ouverte aux personnes qui saisissent l'élevage (plus seulement le chef de site).
create or replace function public.suivi_enregistrer_pesee(
  p_id uuid, p_site uuid, p_boucle text, p_poids numeric, p_date date, p_saisie_le timestamptz default null)
returns jsonb language plpgsql volatile security invoker set search_path = public as $$
declare v_bovin uuid; v_boucle text := upper(btrim(coalesce(p_boucle, ''))); v_inserted uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if not suivi_saisit_elevage(p_site) then
    raise exception 'Vous n''êtes pas chef de ce site.' using errcode = '42501';
  end if;
  if exists (select 1 from suivi_pesees where id = p_id) then
    return jsonb_build_object('statut', 'deja_recue', 'id', p_id);
  end if;
  if v_boucle = '' then raise exception 'Indiquez le numéro de boucle.'; end if;
  select id into v_bovin from suivi_bovins where site_id = p_site and boucle = v_boucle;
  if v_bovin is null then
    raise exception 'Aucun bovin % sur ce site. Vérifiez le numéro.', v_boucle;
  end if;
  if p_poids is null or p_poids < 30 or p_poids > 1000 then
    raise exception 'Un bovin pèse entre 30 et 1 000 kg. Vérifiez la saisie.';
  end if;
  insert into suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id, saisie_le)
  values (p_id, v_bovin, p_site, p_poids, p_date, auth.uid(), coalesce(p_saisie_le, now()))
  on conflict (id) do nothing
  returning id into v_inserted;
  return jsonb_build_object('statut', case when v_inserted is null then 'deja_recue' else 'enregistree' end, 'id', p_id, 'boucle', v_boucle);
end $$;

-- 7. Gestion du registre (responsable embouche et DG) ----------------------
create or replace function public.suivi_enregistrer_animal(
  p_id uuid, p_site uuid, p_boucle text, p_categorie text, p_lot uuid, p_nom text default '',
  p_race text default '', p_sexe text default '', p_date_naissance date default null,
  p_poids_entree numeric default null, p_date_entree date default null,
  p_statut text default 'present', p_date_sortie date default null, p_note text default '')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_boucle text := upper(btrim(coalesce(p_boucle, '')));
begin
  if not suivi_gere_elevage() then
    raise exception 'Réservé au responsable de l''élevage et à la Direction générale.' using errcode = '42501';
  end if;
  if v_boucle = '' then raise exception 'Indiquez le numéro de boucle.'; end if;
  if p_categorie not in ('boeuf', 'vache_laitiere', 'veau') then raise exception 'Choisissez la catégorie.'; end if;
  if not exists (select 1 from suivi_sites where id = p_site) then raise exception 'Site inconnu.'; end if;
  if p_lot is not null and not exists (select 1 from suivi_lots where id = p_lot and site_id = p_site) then
    raise exception 'Cet enclos n''est pas sur ce site.';
  end if;
  if p_poids_entree is not null and (p_poids_entree < 15 or p_poids_entree > 1000) then
    raise exception 'Le poids d''entrée doit être compris entre 15 et 1 000 kg.';
  end if;
  if coalesce(p_statut, 'present') <> 'present' and p_date_sortie is null then
    raise exception 'Indiquez la date de sortie.';
  end if;
  if exists (select 1 from suivi_bovins where site_id = p_site and boucle = v_boucle and id is distinct from p_id) then
    raise exception 'La boucle % existe déjà sur ce site.', v_boucle;
  end if;
  if p_id is null then
    insert into suivi_bovins (site_id, lot_id, boucle, categorie, nom, race, sexe, date_naissance,
                              poids_entree_kg, date_entree, statut, date_sortie, note)
    values (p_site, p_lot, v_boucle, p_categorie, btrim(coalesce(p_nom, '')), btrim(coalesce(p_race, '')),
            coalesce(p_sexe, ''), p_date_naissance, p_poids_entree, coalesce(p_date_entree, current_date),
            coalesce(p_statut, 'present'), case when coalesce(p_statut, 'present') <> 'present' then p_date_sortie end,
            btrim(coalesce(p_note, '')))
    returning id into v_id;
  else
    update suivi_bovins set site_id = p_site, lot_id = p_lot, boucle = v_boucle, categorie = p_categorie,
      nom = btrim(coalesce(p_nom, '')), race = btrim(coalesce(p_race, '')), sexe = coalesce(p_sexe, ''),
      date_naissance = p_date_naissance, poids_entree_kg = p_poids_entree, date_entree = coalesce(p_date_entree, date_entree),
      statut = coalesce(p_statut, 'present'),
      date_sortie = case when coalesce(p_statut, 'present') <> 'present' then p_date_sortie end,
      note = btrim(coalesce(p_note, ''))
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Animal introuvable.'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.suivi_enregistrer_enclos(p_id uuid, p_site uuid, p_code text, p_libelle text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if not suivi_gere_elevage() then
    raise exception 'Réservé au responsable de l''élevage et à la Direction générale.' using errcode = '42501';
  end if;
  if v_code = '' then raise exception 'Indiquez le code de l''enclos.'; end if;
  if exists (select 1 from suivi_lots where site_id = p_site and code = v_code and id is distinct from p_id) then
    raise exception 'L''enclos % existe déjà sur ce site.', v_code;
  end if;
  if p_id is null then
    insert into suivi_lots (site_id, code, libelle)
    values (p_site, v_code, coalesce(nullif(btrim(p_libelle), ''), 'Enclos ' || v_code)) returning id into v_id;
  else
    update suivi_lots set code = v_code, libelle = coalesce(nullif(btrim(p_libelle), ''), 'Enclos ' || v_code)
      where id = p_id and site_id = p_site returning id into v_id;
    if v_id is null then raise exception 'Enclos introuvable.'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.suivi_enregistrer_ouvrier(p_site uuid, p_nom text, p_actif boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not suivi_gere_elevage() then
    raise exception 'Réservé au responsable de l''élevage et à la Direction générale.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_nom, '')) = '' then raise exception 'Indiquez le nom.'; end if;
  insert into suivi_ouvriers (site_id, nom, actif) values (p_site, btrim(p_nom), p_actif)
  on conflict (site_id, nom) do update set actif = excluded.actif;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.suivi_ajouter_aliment(p_nom text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v_id text := lower(regexp_replace(btrim(coalesce(p_nom, '')), '[^a-zA-Z0-9]+', '_', 'g'));
begin
  if not suivi_gere_elevage() then
    raise exception 'Réservé au responsable de l''élevage et à la Direction générale.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_nom, '')) = '' or v_id = '' or v_id = '_' then raise exception 'Indiquez le nom de l''aliment.'; end if;
  insert into suivi_aliments (id, nom, ordre) values (v_id, btrim(p_nom), 50)
  on conflict (id) do update set actif = true, nom = excluded.nom;
  return v_id;
end $$;

-- 8. Calculs ---------------------------------------------------------------
-- Consommation par animal et par jour (part de chaque distribution non annulée).
create or replace function public.suivi_conso_jours(p_du date, p_au date)
returns table (bovin_id uuid, jour date, aliment_id text, kg numeric)
language sql stable security definer set search_path = public as $$
  select a.bovin, r.date_ration, r.aliment_id, sum(r.quantite_kg / cardinality(r.repartie_sur))
  from suivi_rations r cross join lateral unnest(r.repartie_sur) as a(bovin)
  where r.annulee_le is null and r.date_ration between p_du and p_au
  group by 1, 2, 3
$$;

-- Points de poids d'un animal : poids d'entrée puis pesées (dernière du jour).
create or replace function public.suivi_points_poids(p_bovin uuid)
returns table (jour date, poids numeric, source text)
language sql stable security definer set search_path = public as $$
  select distinct on (jour) jour, poids, source from (
    select p.date_pesee as jour, p.poids_kg as poids, 'pesée' as source, p.recue_le as ordre, 1 as prio
      from suivi_pesees p where p.bovin_id = p_bovin
    union all
    select b.date_entree, b.poids_entree_kg, 'entrée', b.cree_le, 2
      from suivi_bovins b where b.id = p_bovin and b.poids_entree_kg is not null and b.date_entree is not null
  ) x order by jour, prio, ordre desc
$$;

-- Indicateurs d'un animal : GMQ récent (2 dernières pesées), GMQ et indice de
-- consommation sur les 90 derniers jours de pesées, conso moyenne sur 7 jours.
create or replace function public.suivi_indicateurs_bovin(p_bovin uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  l record; prev record; f record;
  v_conso numeric; v_conso7 numeric; v_jours7 int;
  v_gmq_recent numeric; v_gmq_periode numeric; v_ic numeric;
begin
  select * into l from suivi_points_poids(p_bovin) order by jour desc limit 1;
  select * into prev from suivi_points_poids(p_bovin) where jour < l.jour order by jour desc limit 1;
  select * into f from suivi_points_poids(p_bovin) where jour >= l.jour - 90 and jour < l.jour order by jour asc limit 1;
  if prev.jour is not null then
    v_gmq_recent := round((l.poids - prev.poids) / (l.jour - prev.jour) * 1000);
  end if;
  if f.jour is not null then
    v_gmq_periode := round((l.poids - f.poids) / (l.jour - f.jour) * 1000);
    select sum(kg) into v_conso from suivi_conso_jours(f.jour, l.jour - 1) c where c.bovin_id = p_bovin;
    if l.poids > f.poids and coalesce(v_conso, 0) > 0 then
      v_ic := round(v_conso / (l.poids - f.poids), 1);
    end if;
  end if;
  select sum(kg), count(distinct jour) into v_conso7, v_jours7
    from suivi_conso_jours(current_date - 6, current_date) c where c.bovin_id = p_bovin;
  return jsonb_build_object(
    'dernier_poids', l.poids, 'derniere_pesee', l.jour, 'source', l.source,
    'precedent_poids', prev.poids, 'precedente_pesee', prev.jour,
    'gmq_recent', v_gmq_recent, 'gmq_periode', v_gmq_periode, 'periode_du', f.jour,
    'conso_periode', round(v_conso, 1), 'ic', v_ic,
    'conso_jour_7j', case when v_jours7 > 0 then round(v_conso7 / 7, 1) end,
    'jours_nourris_7j', coalesce(v_jours7, 0));
end $$;

-- Fiche d'un animal.
create or replace function public.suivi_fiche_animal(p_bovin uuid, p_jours integer default 60)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_du date := current_date - greatest(least(coalesce(p_jours, 60), 365), 7) + 1;
begin
  if not (suivi_voit_elevage() or suivi_voit_bovin(p_bovin)) then
    raise exception 'Animal non autorisé.' using errcode = '42501';
  end if;
  if not exists (select 1 from suivi_bovins where id = p_bovin) then raise exception 'Animal introuvable.'; end if;
  return jsonb_build_object(
    'animal', (select jsonb_build_object('id', b.id, 'boucle', b.boucle, 'nom', b.nom, 'categorie', b.categorie,
                 'race', b.race, 'sexe', b.sexe, 'date_naissance', b.date_naissance, 'statut', b.statut,
                 'date_sortie', b.date_sortie, 'note', b.note, 'poids_entree', b.poids_entree_kg, 'date_entree', b.date_entree,
                 'lot', l.code, 'lot_id', b.lot_id, 'site', s.nom, 'site_id', s.id)
               from suivi_bovins b join suivi_sites s on s.id = b.site_id left join suivi_lots l on l.id = b.lot_id
               where b.id = p_bovin),
    'indicateurs', suivi_indicateurs_bovin(p_bovin),
    'du', v_du, 'au', current_date,
    'points', coalesce((select jsonb_agg(jsonb_build_object('jour', x.jour, 'poids', x.poids, 'source', x.source,
                  'gain', x.poids - x.prec_poids, 'jours', x.jour - x.prec_jour,
                  'gmq', case when x.prec_jour is not null then round((x.poids - x.prec_poids) / (x.jour - x.prec_jour) * 1000) end)
                  order by x.jour)
               from (select pp.*, lag(pp.poids) over (order by pp.jour) prec_poids, lag(pp.jour) over (order by pp.jour) prec_jour
                     from suivi_points_poids(p_bovin) pp) x), '[]'::jsonb),
    'conso', coalesce((select jsonb_agg(jsonb_build_object('jour', d.jour, 'kg', round(coalesce(t.kg, 0), 1),
                  'aliments', coalesce(t.detail, '{}'::jsonb)) order by d.jour)
               from generate_series(v_du, current_date, interval '1 day') as d(jour)
               left join lateral (
                 select sum(c.kg) kg, jsonb_object_agg(c.aliment_id, round(c.kg, 1)) detail
                 from suivi_conso_jours(d.jour::date, d.jour::date) c where c.bovin_id = p_bovin) t on true), '[]'::jsonb),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom, 'kg', round(t.kg, 1)) order by t.kg desc)
               from (select c.aliment_id, sum(c.kg) kg from suivi_conso_jours(v_du, current_date) c
                     where c.bovin_id = p_bovin group by 1) t join suivi_aliments a on a.id = t.aliment_id), '[]'::jsonb),
    'distributions', coalesce((select jsonb_agg(x order by x->>'date' desc, x->>'recue_le' desc) from (
               select jsonb_build_object('date', r.date_ration, 'aliment', a.nom, 'quantite', r.quantite_kg,
                      'part', round(r.quantite_kg / cardinality(r.repartie_sur), 1), 'animaux', cardinality(r.repartie_sur),
                      'cible', case when r.lot_id is null then 'animal' else 'Enclos ' || l.code end,
                      'moment', r.moment, 'par', coalesce(nullif(r.donne_par, ''), pr.nom), 'recue_le', r.recue_le) x
               from suivi_rations r join suivi_aliments a on a.id = r.aliment_id join suivi_profils pr on pr.id = r.auteur_id
               left join suivi_lots l on l.id = r.lot_id
               where r.annulee_le is null and p_bovin = any (r.repartie_sur) and r.date_ration >= v_du
               order by r.date_ration desc, r.recue_le desc limit 40) t), '[]'::jsonb)
  );
end $$;

-- Synthèse élevage : par catégorie, par animal, courbes.
create or replace function public.suivi_elevage_synthese(p_jours integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_jours int := greatest(least(coalesce(p_jours, 30), 180), 7);
  v_du date := current_date - v_jours + 1;
  v_animaux jsonb;
  v_nourris uuid[];
begin
  if not suivi_voit_elevage() then
    raise exception 'Réservé à la Direction générale, au Président et au responsable de l''élevage.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'boucle', b.boucle, 'nom', b.nom, 'categorie', b.categorie,
           'enclos', l.code, 'site', s.nom, 'conso_periode', round(coalesce(cp.kg, 0), 1),
           'indicateurs', suivi_indicateurs_bovin(b.id)) order by b.categorie, b.boucle), '[]'::jsonb)
    into v_animaux
    from suivi_bovins b join suivi_sites s on s.id = b.site_id left join suivi_lots l on l.id = b.lot_id
    left join lateral (select sum(c.kg) kg from suivi_conso_jours(v_du, current_date) c where c.bovin_id = b.id) cp on true
    where b.statut = 'present';
  select coalesce(array_agg(distinct c.bovin_id), '{}') into v_nourris
    from suivi_conso_jours(current_date - 1, current_date - 1) c;

  return jsonb_build_object(
    'du', v_du, 'au', current_date, 'jours', v_jours,
    'animaux', v_animaux,
    'categories', coalesce((select jsonb_agg(t.obj order by array_position(array['vache_laitiere', 'boeuf', 'veau'], t.categorie))
      from (select k.categorie, jsonb_build_object(
        'categorie', k.categorie,
        'effectif', count(*),
        'conso_periode', round(sum((a->>'conso_periode')::numeric), 1),
        'conso_tete_jour', round(sum((a->>'conso_periode')::numeric) / count(*) / v_jours, 1),
        'poids_moyen', round(avg((a->'indicateurs'->>'dernier_poids')::numeric)),
        'gmq_moyen', round(avg((a->'indicateurs'->>'gmq_periode')::numeric)),
        'ic_moyen', round(avg((a->'indicateurs'->>'ic')::numeric), 1),
        'sans_pesee_30j', count(*) filter (where (a->'indicateurs'->>'derniere_pesee') is null
                                             or (a->'indicateurs'->>'derniere_pesee')::date < current_date - 30),
        'en_perte', count(*) filter (where (a->'indicateurs'->>'gmq_recent')::numeric < 0),
        'non_nourris_hier', count(*) filter (where not (a->>'id')::uuid = any (v_nourris))) obj
      from jsonb_array_elements(v_animaux) a cross join lateral (select a->>'categorie' as categorie) k
      group by k.categorie) t), '[]'::jsonb),
    -- Consommation totale par jour et par catégorie (kg).
    'conso', coalesce((select jsonb_agg(jsonb_build_object('jour', d.jour,
          'vache_laitiere', round(coalesce(t.vl, 0), 1), 'boeuf', round(coalesce(t.bo, 0), 1), 'veau', round(coalesce(t.ve, 0), 1),
          'total', round(coalesce(t.vl, 0) + coalesce(t.bo, 0) + coalesce(t.ve, 0), 1)) order by d.jour)
        from generate_series(v_du, current_date, interval '1 day') as d(jour)
        left join lateral (
          select sum(c.kg) filter (where b.categorie = 'vache_laitiere') vl,
                 sum(c.kg) filter (where b.categorie = 'boeuf') bo,
                 sum(c.kg) filter (where b.categorie = 'veau') ve
          from suivi_conso_jours(d.jour::date, d.jour::date) c join suivi_bovins b on b.id = c.bovin_id) t on true), '[]'::jsonb),
    -- Poids moyen par catégorie, chaque semaine (dernier poids connu de chaque animal présent).
    'croissance', coalesce((select jsonb_agg(jsonb_build_object('jour', t.jour, 'vache_laitiere', t.vl, 'boeuf', t.bo, 'veau', t.ve)
          order by t.jour)
        from (select w.jour,
                round(avg(pp.poids) filter (where b.categorie = 'vache_laitiere'), 1) vl,
                round(avg(pp.poids) filter (where b.categorie = 'boeuf'), 1) bo,
                round(avg(pp.poids) filter (where b.categorie = 'veau'), 1) ve
              from (select (current_date - 7 * g)::date jour from generate_series(0, greatest(v_jours / 7, 8)) g) w
              cross join suivi_bovins b
              cross join lateral (select p.poids from suivi_points_poids(b.id) p where p.jour <= w.jour order by p.jour desc limit 1) pp
              where b.statut = 'present' or b.date_sortie > w.jour
              group by w.jour) t), '[]'::jsonb),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom, 'kg', round(t.kg, 1)) order by t.kg desc)
        from (select c.aliment_id, sum(c.kg) kg from suivi_conso_jours(v_du, current_date) c group by 1) t
        join suivi_aliments a on a.id = t.aliment_id), '[]'::jsonb),
    'saisies', jsonb_build_object(
        'aujourdhui', (select count(*) from suivi_rations where date_ration = current_date and annulee_le is null),
        'derniere', (select max(recue_le) from suivi_rations where annulee_le is null))
  );
end $$;

-- Registre complet (lecture) pour l'écran Registre.
create or replace function public.suivi_registre(p_site uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_voit_elevage() then
    raise exception 'Réservé à la Direction générale, au Président et au responsable de l''élevage.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gestion', suivi_gere_elevage(),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom,
               'tetes', (select count(*) from suivi_bovins b where b.site_id = s.id and b.statut = 'present')) order by s.nom)
             from suivi_sites s
             where s.code = 'FERME' or exists (select 1 from suivi_bovins b where b.site_id = s.id)
                or exists (select 1 from suivi_lots l where l.site_id = s.id)), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'site_id', l.site_id, 'code', l.code, 'libelle', l.libelle,
              'tetes', (select count(*) from suivi_bovins b where b.lot_id = l.id and b.statut = 'present')) order by l.code)
             from suivi_lots l where p_site is null or l.site_id = p_site), '[]'::jsonb),
    'ouvriers', coalesce((select jsonb_agg(jsonb_build_object('site_id', o.site_id, 'nom', o.nom, 'actif', o.actif) order by o.nom)
             from suivi_ouvriers o where p_site is null or o.site_id = p_site), '[]'::jsonb),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom) order by a.ordre, a.nom)
             from suivi_aliments a where a.actif), '[]'::jsonb),
    'animaux', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'site_id', b.site_id, 'boucle', b.boucle, 'nom', b.nom,
              'categorie', b.categorie, 'race', b.race, 'sexe', b.sexe, 'date_naissance', b.date_naissance,
              'lot_id', b.lot_id, 'lot', l.code, 'poids_entree', b.poids_entree_kg, 'date_entree', b.date_entree,
              'statut', b.statut, 'date_sortie', b.date_sortie, 'note', b.note,
              'dernier_poids', coalesce(dp.poids_kg, b.poids_entree_kg), 'derniere_date', coalesce(dp.date_pesee, b.date_entree))
              order by b.statut <> 'present', b.categorie, b.boucle)
             from suivi_bovins b left join suivi_lots l on l.id = b.lot_id
             left join lateral (select p.* from suivi_pesees p where p.bovin_id = b.id order by p.date_pesee desc, p.recue_le desc limit 1) dp on true
             where p_site is null or b.site_id = p_site), '[]'::jsonb)
  );
end $$;

revoke all on function public.suivi_conso_jours(date, date), public.suivi_points_poids(uuid),
  public.suivi_indicateurs_bovin(uuid) from public, anon, authenticated;
revoke all on function public.suivi_elevage_saisie(uuid),
  public.suivi_enregistrer_ration(uuid, uuid, text, uuid, text, numeric, date, text, text, timestamptz),
  public.suivi_annuler_ration(uuid),
  public.suivi_enregistrer_animal(uuid, uuid, text, text, uuid, text, text, text, date, numeric, date, text, date, text),
  public.suivi_enregistrer_enclos(uuid, uuid, text, text), public.suivi_enregistrer_ouvrier(uuid, text, boolean),
  public.suivi_ajouter_aliment(text), public.suivi_fiche_animal(uuid, integer), public.suivi_elevage_synthese(integer),
  public.suivi_registre(uuid)
  from public, anon;
grant execute on function public.suivi_elevage_saisie(uuid),
  public.suivi_enregistrer_ration(uuid, uuid, text, uuid, text, numeric, date, text, text, timestamptz),
  public.suivi_annuler_ration(uuid),
  public.suivi_enregistrer_animal(uuid, uuid, text, text, uuid, text, text, text, date, numeric, date, text, date, text),
  public.suivi_enregistrer_enclos(uuid, uuid, text, text), public.suivi_enregistrer_ouvrier(uuid, text, boolean),
  public.suivi_ajouter_aliment(text), public.suivi_fiche_animal(uuid, integer), public.suivi_elevage_synthese(integer),
  public.suivi_registre(uuid)
  to authenticated;

-- 9. Accès « Tablette élevage » (rôle Ouvrier) -------------------------------
-- Un compte partagé pour la tablette de la ferme : il ne peut que saisir
-- l'aliment et les pesées. Créé déjà confirmé : AUCUN e-mail n'est envoyé.
-- Seule l'empreinte du mot de passe figure ici (mot de passe dans identifiants.md).
insert into public.suivi_invitations (id, nom, fonction, email, roles, activites, sites)
select 'tablette-elevage', 'Tablette élevage', 'Saisie de l''aliment et des pesées par les ouvriers',
       'tablette.elevage@melifera.africa', array['ouvrier'], '{}', array[s.id]
from public.suivi_sites s where s.code = 'FERME'
on conflict (id) do nothing;

with crees as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
    email_change, email_change_token_new)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'tablette.elevage@melifera.africa', '$2a$10$zOLDVO01L.Na86hxLtWDlODv8dK2bOaF2XRdnlFbPOkOJp2xZjH6.', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nom', 'Tablette élevage'), now(), now(), '', '', '', ''
  where not exists (select 1 from auth.users u where lower(u.email) = 'tablette.elevage@melifera.africa')
  returning id, email
)
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now(), now()
from crees
on conflict (provider_id, provider) do nothing;
