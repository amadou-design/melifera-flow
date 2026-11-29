-- =====================================================================
-- Suivi Projets — V1 pilote
-- Comptes personnels, rôles cumulables, sites, chantiers, pesées,
-- grandes tâches, points d'avancement, blocages et décisions de la DG.
--
-- Migration purement additive : aucune table existante (requests,
-- app_settings) n'est modifiée. Les droits sont appliqués dans la base
-- (RLS + fonctions), jamais seulement à l'écran.
-- =====================================================================

create extension if not exists pgcrypto;

create type public.suivi_role as enum ('chef_site', 'directeur', 'dg');
create type public.suivi_tenable as enum ('vert', 'orange', 'rouge');
create type public.suivi_blocage_statut as enum ('ouvert', 'decide', 'leve');

-- ---------------------------------------------------------------------
-- Référentiel
-- ---------------------------------------------------------------------
create table public.suivi_profils (
  id uuid primary key references auth.users(id) on delete cascade,
  nom text not null check (btrim(nom) <> ''),
  fonction text not null default '',
  created_at timestamptz not null default now()
);

-- Une personne peut cumuler plusieurs rôles (ex. chef de site + directeur).
create table public.suivi_roles (
  user_id uuid not null references public.suivi_profils(id) on delete cascade,
  role public.suivi_role not null,
  primary key (user_id, role)
);

create table public.suivi_sites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  nom text not null,
  activite text not null default ''
);

-- Sites attribués à un chef de site.
create table public.suivi_affectations (
  user_id uuid not null references public.suivi_profils(id) on delete cascade,
  site_id uuid not null references public.suivi_sites(id) on delete cascade,
  primary key (user_id, site_id)
);

create table public.suivi_chantiers (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (btrim(nom) <> ''),
  objectif text not null default '',
  directeur_id uuid references public.suivi_profils(id),
  created_at timestamptz not null default now()
);
create index suivi_chantiers_directeur_idx on public.suivi_chantiers (directeur_id);

create table public.suivi_chantier_sites (
  chantier_id uuid not null references public.suivi_chantiers(id) on delete cascade,
  site_id uuid not null references public.suivi_sites(id) on delete cascade,
  primary key (chantier_id, site_id)
);

-- Un lot d'animaux vit sur un site et peut être suivi par un chantier.
create table public.suivi_lots (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.suivi_sites(id),
  chantier_id uuid references public.suivi_chantiers(id),
  code text not null,
  libelle text not null,
  unique (site_id, code)
);
create index suivi_lots_chantier_idx on public.suivi_lots (chantier_id);

create table public.suivi_bovins (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.suivi_sites(id),
  lot_id uuid references public.suivi_lots(id),
  boucle text not null check (boucle <> '' and boucle = upper(btrim(boucle))),
  categorie text not null default 'boeuf',
  poids_entree_kg numeric(6,1),
  date_entree date,
  unique (site_id, boucle)
);
create index suivi_bovins_lot_idx on public.suivi_bovins (lot_id);

-- ---------------------------------------------------------------------
-- Pesées (parcours 1)
-- L'identifiant est généré par la tablette : un renvoi après une coupure
-- réseau retombe sur la même clé et n'est jamais enregistré deux fois.
-- ---------------------------------------------------------------------
create table public.suivi_pesees (
  id uuid primary key,
  bovin_id uuid not null references public.suivi_bovins(id),
  site_id uuid not null references public.suivi_sites(id),
  poids_kg numeric(6,1) not null check (poids_kg between 30 and 1000),
  date_pesee date not null,
  auteur_id uuid not null references public.suivi_profils(id),
  saisie_le timestamptz not null default now(),
  recue_le timestamptz not null default now()
);
create index suivi_pesees_site_date_idx on public.suivi_pesees (site_id, date_pesee desc);
create index suivi_pesees_bovin_date_idx on public.suivi_pesees (bovin_id, date_pesee desc);

-- ---------------------------------------------------------------------
-- Chantiers (parcours 2)
-- ---------------------------------------------------------------------
create table public.suivi_taches (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references public.suivi_chantiers(id) on delete cascade,
  ordre integer not null default 0,
  nom text not null check (btrim(nom) <> ''),
  responsable text not null default '',
  livrable text not null default '',
  echeance date not null,
  critique boolean not null default false,
  validee boolean not null default false,
  avancement integer not null default 0 check (avancement between 0 and 100),
  maj_le timestamptz,
  maj_par uuid references public.suivi_profils(id)
);
create index suivi_taches_chantier_idx on public.suivi_taches (chantier_id, ordre);

create table public.suivi_points (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references public.suivi_chantiers(id) on delete cascade,
  tache_id uuid references public.suivi_taches(id),
  auteur_id uuid not null references public.suivi_profils(id),
  date_point date not null default current_date,
  cree_le timestamptz not null default now(),
  tenable public.suivi_tenable not null,
  avance text not null default '',
  bloque text not null default ''
);
create index suivi_points_chantier_idx on public.suivi_points (chantier_id, cree_le desc);

create table public.suivi_blocages (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references public.suivi_chantiers(id) on delete cascade,
  tache_id uuid references public.suivi_taches(id),
  cause text not null check (btrim(cause) <> ''),
  critique boolean not null default false,
  decision_attendue text not null check (btrim(decision_attendue) <> ''),
  echeance_decision date not null,
  statut public.suivi_blocage_statut not null default 'ouvert',
  signale_par uuid not null references public.suivi_profils(id),
  signale_le timestamptz not null default now(),
  decision text,
  decide_par uuid references public.suivi_profils(id),
  decide_le timestamptz,
  leve_par uuid references public.suivi_profils(id),
  leve_le timestamptz,
  leve_commentaire text
);
create index suivi_blocages_chantier_idx on public.suivi_blocages (chantier_id, signale_le desc);

-- Journal immuable de chaque chantier (alimenté uniquement par la base).
create table public.suivi_journal (
  id bigint generated always as identity primary key,
  chantier_id uuid not null references public.suivi_chantiers(id) on delete cascade,
  at timestamptz not null default now(),
  auteur_id uuid references public.suivi_profils(id),
  type text not null,
  texte text not null
);
create index suivi_journal_chantier_idx on public.suivi_journal (chantier_id, at desc);

-- ---------------------------------------------------------------------
-- Fonctions de droits (SECURITY DEFINER pour éviter la récursion RLS)
-- ---------------------------------------------------------------------
create or replace function public.suivi_a_role(p_role public.suivi_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from suivi_roles where user_id = auth.uid() and role = p_role)
$$;

create or replace function public.suivi_est_chef_de(p_site uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('chef_site')
     and exists (select 1 from suivi_affectations where user_id = auth.uid() and site_id = p_site)
$$;

create or replace function public.suivi_dirige(p_chantier uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('directeur')
     and exists (select 1 from suivi_chantiers where id = p_chantier and directeur_id = auth.uid())
$$;

create or replace function public.suivi_voit_chantier(p_chantier uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or suivi_dirige(p_chantier)
$$;

create or replace function public.suivi_voit_lot(p_lot uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or exists (
    select 1 from suivi_lots l
    where l.id = p_lot
      and (suivi_est_chef_de(l.site_id) or (l.chantier_id is not null and suivi_dirige(l.chantier_id)))
  )
$$;

create or replace function public.suivi_voit_bovin(p_bovin uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or exists (
    select 1 from suivi_bovins b
    left join suivi_lots l on l.id = b.lot_id
    where b.id = p_bovin
      and (suivi_est_chef_de(b.site_id) or (l.chantier_id is not null and suivi_dirige(l.chantier_id)))
  )
$$;

create or replace function public.suivi_voit_site(p_site uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg')
      or suivi_est_chef_de(p_site)
      or exists (select 1 from suivi_chantier_sites cs where cs.site_id = p_site and suivi_dirige(cs.chantier_id))
      or exists (select 1 from suivi_lots l where l.site_id = p_site and l.chantier_id is not null and suivi_dirige(l.chantier_id))
$$;

-- ---------------------------------------------------------------------
-- Droits d'accès
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['suivi_profils','suivi_roles','suivi_sites','suivi_affectations','suivi_chantiers',
    'suivi_chantier_sites','suivi_lots','suivi_bovins','suivi_pesees','suivi_taches','suivi_points',
    'suivi_blocages','suivi_journal']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

grant insert on public.suivi_pesees, public.suivi_points, public.suivi_blocages to authenticated;
-- Le directeur ne peut modifier que l'avancement d'une tâche ; la DG et le
-- directeur ne touchent qu'aux colonnes de décision et de levée.
grant update (avancement, validee) on public.suivi_taches to authenticated;
grant update (decision, statut, leve_commentaire) on public.suivi_blocages to authenticated;

revoke all on function public.suivi_a_role(public.suivi_role), public.suivi_est_chef_de(uuid), public.suivi_dirige(uuid),
  public.suivi_voit_chantier(uuid), public.suivi_voit_lot(uuid), public.suivi_voit_bovin(uuid), public.suivi_voit_site(uuid)
  from public, anon;
grant execute on function public.suivi_a_role(public.suivi_role), public.suivi_est_chef_de(uuid), public.suivi_dirige(uuid),
  public.suivi_voit_chantier(uuid), public.suivi_voit_lot(uuid), public.suivi_voit_bovin(uuid), public.suivi_voit_site(uuid)
  to authenticated;

-- Les noms des collègues sont visibles par toute personne connectée (auteurs des saisies).
create policy suivi_profils_lecture on public.suivi_profils for select to authenticated using (true);
create policy suivi_roles_lecture on public.suivi_roles for select to authenticated
  using (user_id = auth.uid() or public.suivi_a_role('dg'));
create policy suivi_affectations_lecture on public.suivi_affectations for select to authenticated
  using (user_id = auth.uid() or public.suivi_a_role('dg'));
create policy suivi_sites_lecture on public.suivi_sites for select to authenticated
  using (public.suivi_voit_site(id));
create policy suivi_chantiers_lecture on public.suivi_chantiers for select to authenticated
  using (public.suivi_voit_chantier(id));
create policy suivi_chantier_sites_lecture on public.suivi_chantier_sites for select to authenticated
  using (public.suivi_voit_chantier(chantier_id));
create policy suivi_lots_lecture on public.suivi_lots for select to authenticated
  using (public.suivi_voit_lot(id));
create policy suivi_bovins_lecture on public.suivi_bovins for select to authenticated
  using (public.suivi_voit_bovin(id));

create policy suivi_pesees_lecture on public.suivi_pesees for select to authenticated
  using (public.suivi_voit_bovin(bovin_id));
create policy suivi_pesees_saisie on public.suivi_pesees for insert to authenticated
  with check (auteur_id = auth.uid() and public.suivi_est_chef_de(site_id));

create policy suivi_taches_lecture on public.suivi_taches for select to authenticated
  using (public.suivi_voit_chantier(chantier_id));
create policy suivi_taches_maj on public.suivi_taches for update to authenticated
  using (public.suivi_dirige(chantier_id)) with check (public.suivi_dirige(chantier_id));

create policy suivi_points_lecture on public.suivi_points for select to authenticated
  using (public.suivi_voit_chantier(chantier_id));
create policy suivi_points_saisie on public.suivi_points for insert to authenticated
  with check (auteur_id = auth.uid() and public.suivi_dirige(chantier_id));

create policy suivi_blocages_lecture on public.suivi_blocages for select to authenticated
  using (public.suivi_voit_chantier(chantier_id));
create policy suivi_blocages_signalement on public.suivi_blocages for insert to authenticated
  with check (signale_par = auth.uid() and public.suivi_dirige(chantier_id) and statut = 'ouvert'
              and decision is null and decide_par is null and leve_par is null);
create policy suivi_blocages_suite on public.suivi_blocages for update to authenticated
  using (public.suivi_dirige(chantier_id) or public.suivi_a_role('dg'))
  with check (public.suivi_dirige(chantier_id) or public.suivi_a_role('dg'));

create policy suivi_journal_lecture on public.suivi_journal for select to authenticated
  using (public.suivi_voit_chantier(chantier_id));

-- ---------------------------------------------------------------------
-- Validations et horodatage côté base
-- ---------------------------------------------------------------------
create or replace function public.suivi_journaliser(p_chantier uuid, p_type text, p_texte text)
returns void language sql security definer set search_path = public as $$
  insert into suivi_journal (chantier_id, auteur_id, type, texte) values (p_chantier, auth.uid(), p_type, p_texte)
$$;
revoke all on function public.suivi_journaliser(uuid, text, text) from public, anon, authenticated;

create or replace function public.suivi_bovins_garde() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.lot_id is not null and not exists (select 1 from suivi_lots where id = new.lot_id and site_id = new.site_id) then
    raise exception 'Le lot doit appartenir au site du bovin.';
  end if;
  return new;
end $$;
create trigger suivi_bovins_garde before insert or update on public.suivi_bovins
  for each row execute function public.suivi_bovins_garde();

create or replace function public.suivi_pesees_garde() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_site uuid;
begin
  if tg_op <> 'INSERT' then
    raise exception 'Une pesée enregistrée ne se modifie pas et ne se supprime pas.';
  end if;
  select site_id into v_site from suivi_bovins where id = new.bovin_id;
  if v_site is null or v_site <> new.site_id then
    raise exception 'Ce bovin n''est pas rattaché à ce site.';
  end if;
  if new.date_pesee > current_date + 1 then
    raise exception 'La date de pesée ne peut pas être dans le futur.';
  end if;
  if new.date_pesee < current_date - 60 then
    raise exception 'La date de pesée a plus de 60 jours : vérifiez la saisie.';
  end if;
  -- L'auteur est celui de la session ; la réception est horodatée par le serveur.
  if auth.uid() is not null then new.auteur_id := auth.uid(); end if;
  new.recue_le := now();
  if new.saisie_le is null or new.saisie_le > now() + interval '5 minutes' then new.saisie_le := now(); end if;
  return new;
end $$;
create trigger suivi_pesees_garde before insert or update or delete on public.suivi_pesees
  for each row execute function public.suivi_pesees_garde();

create or replace function public.suivi_taches_garde() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(auth.uid(), new.maj_par);
  if new.avancement is distinct from old.avancement or new.validee is distinct from old.validee then
    perform suivi_journaliser(new.chantier_id, 'tache',
      format('Tâche « %s » : %s %%%s.', new.nom, new.avancement, case when new.validee and not old.validee then ', livrable validé' else '' end));
  end if;
  return new;
end $$;
create trigger suivi_taches_garde before update on public.suivi_taches
  for each row execute function public.suivi_taches_garde();

create or replace function public.suivi_points_garde() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tenable in ('orange', 'rouge') and btrim(new.bloque) = '' then
    raise exception 'Expliquez ce qui menace ou bloque le chantier.';
  end if;
  new.date_point := current_date;
  new.cree_le := now();
  return new;
end $$;
create trigger suivi_points_garde before insert on public.suivi_points
  for each row execute function public.suivi_points_garde();

-- Journal écrit après l'insertion réelle (jamais pour un doublon ignoré).
create or replace function public.suivi_points_journal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform suivi_journaliser(new.chantier_id, 'point',
    format('Point d''avancement : %s.%s', case new.tenable when 'vert' then 'tenable' when 'orange' then 'menacé' else 'bloqué' end,
      case when btrim(new.avance) <> '' then ' ' || new.avance else '' end));
  return null;
end $$;
create trigger suivi_points_journal after insert on public.suivi_points
  for each row execute function public.suivi_points_journal();

-- Cycle d'un blocage : ouvert → décidé (DG) → levé (directeur).
-- Une décision de la DG ne lève jamais le blocage : seul le directeur le confirme.
create or replace function public.suivi_blocages_garde() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.echeance_decision < current_date then
      raise exception 'La date limite de décision ne peut pas être passée.';
    end if;
    if new.tache_id is not null and not exists (select 1 from suivi_taches where id = new.tache_id and chantier_id = new.chantier_id) then
      raise exception 'Cette tâche n''appartient pas au chantier.';
    end if;
    new.signale_le := now();
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Un blocage ne se supprime pas : il est levé par le directeur.';
  end if;

  if old.statut = 'leve' then
    raise exception 'Ce blocage est déjà levé.';
  end if;

  if new.decision is distinct from old.decision then
    if not suivi_a_role('dg') then
      raise exception 'Seule la Direction générale consigne une décision.';
    end if;
    if old.statut <> 'ouvert' or old.decision is not null then
      raise exception 'Une décision a déjà été consignée pour ce blocage.';
    end if;
    if coalesce(btrim(new.decision), '') = '' then
      raise exception 'Indiquez la décision.';
    end if;
    if new.statut not in ('decide') then
      raise exception 'Une décision ne lève pas le blocage : le directeur doit le confirmer.';
    end if;
    new.decide_par := auth.uid();
    new.decide_le := now();
    perform suivi_journaliser(new.chantier_id, 'decision', format('Décision de la DG : %s', new.decision));
  elsif new.statut = 'leve' then
    if not suivi_dirige(new.chantier_id) then
      raise exception 'Seul le directeur du chantier confirme qu''un blocage est levé.';
    end if;
    new.leve_par := auth.uid();
    new.leve_le := now();
    perform suivi_journaliser(new.chantier_id, 'levee',
      format('Blocage levé : %s%s', new.cause, case when coalesce(btrim(new.leve_commentaire), '') <> '' then ' — ' || new.leve_commentaire else '' end));
  elsif new.statut is distinct from old.statut then
    raise exception 'Changement de statut non autorisé.';
  end if;
  return new;
end $$;
create trigger suivi_blocages_garde before insert or update or delete on public.suivi_blocages
  for each row execute function public.suivi_blocages_garde();

create or replace function public.suivi_blocages_journal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform suivi_journaliser(new.chantier_id, 'blocage',
    format('Blocage signalé : %s Décision attendue de la DG : %s, avant le %s.', new.cause, new.decision_attendue, to_char(new.echeance_decision, 'DD/MM/YYYY')));
  return null;
end $$;
create trigger suivi_blocages_journal after insert on public.suivi_blocages
  for each row execute function public.suivi_blocages_journal();

create or replace function public.suivi_journal_immuable() returns trigger
language plpgsql as $$
begin
  raise exception 'Le journal du chantier est immuable.';
end $$;
create trigger suivi_journal_immuable before update or delete on public.suivi_journal
  for each row execute function public.suivi_journal_immuable();

-- ---------------------------------------------------------------------
-- Fonctions appelées par l'application (SECURITY INVOKER : la RLS s'applique)
-- ---------------------------------------------------------------------

-- Qui suis-je : rôles, sites attribués, chantiers dirigés.
create or replace function public.suivi_moi()
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'nom', p.nom,
    'fonction', p.fonction,
    'roles', coalesce((select jsonb_agg(r.role order by r.role) from suivi_roles r where r.user_id = p.id), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom, 'activite', s.activite) order by s.nom)
                       from suivi_affectations a join suivi_sites s on s.id = a.site_id
                       where a.user_id = p.id and suivi_a_role('chef_site')), '[]'::jsonb)
  )
  from suivi_profils p where p.id = auth.uid()
$$;

-- Écran « Mon site » : bovins avec dernier poids, lots et dernières pesées.
create or replace function public.suivi_site(p_site uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb;
begin
  if not suivi_voit_site(p_site) then
    raise exception 'Site non autorisé.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'site', (select jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom, 'activite', s.activite) from suivi_sites s where s.id = p_site),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'libelle', l.libelle,
              'tetes', (select count(*) from suivi_bovins b where b.lot_id = l.id)) order by l.code)
             from suivi_lots l where l.site_id = p_site), '[]'::jsonb),
    'bovins', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'boucle', b.boucle, 'categorie', b.categorie,
              'lot', l.code, 'dernier_poids', coalesce(dp.poids_kg, b.poids_entree_kg), 'derniere_date', coalesce(dp.date_pesee, b.date_entree),
              'source', case when dp.id is null then 'entrée' else 'pesée' end) order by b.boucle)
             from suivi_bovins b
             left join suivi_lots l on l.id = b.lot_id
             left join lateral (select p.* from suivi_pesees p where p.bovin_id = b.id order by p.date_pesee desc, p.recue_le desc limit 1) dp on true
             where b.site_id = p_site), '[]'::jsonb),
    'pesees', coalesce((select jsonb_agg(x order by x->>'recue_le' desc) from (
              select jsonb_build_object('id', p.id, 'boucle', b.boucle, 'poids_kg', p.poids_kg, 'date_pesee', p.date_pesee,
                     'auteur', pr.nom, 'saisie_le', p.saisie_le, 'recue_le', p.recue_le) x
              from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id join suivi_profils pr on pr.id = p.auteur_id
              where p.site_id = p_site order by p.recue_le desc limit 30) t), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- Enregistre une pesée. Idempotent : renvoyer la même pesée (même id) ne crée
-- jamais de doublon, ce qui permet à la tablette de réessayer sans risque.
create or replace function public.suivi_enregistrer_pesee(
  p_id uuid, p_site uuid, p_boucle text, p_poids numeric, p_date date, p_saisie_le timestamptz default null)
returns jsonb language plpgsql volatile security invoker set search_path = public as $$
declare v_bovin uuid; v_boucle text := upper(btrim(coalesce(p_boucle, ''))); v_inserted uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if not suivi_est_chef_de(p_site) then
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

-- Pesées d'un lot sur une période : nombre de bovins distincts pesés + détail.
create or replace function public.suivi_pesees_lot(p_lot uuid, p_du date, p_au date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb;
begin
  if not suivi_voit_lot(p_lot) then
    raise exception 'Lot non autorisé.' using errcode = '42501';
  end if;
  if p_du > p_au then raise exception 'La période est invalide.'; end if;
  select jsonb_build_object(
    'lot', (select jsonb_build_object('id', l.id, 'code', l.code, 'libelle', l.libelle, 'site', s.nom)
             from suivi_lots l join suivi_sites s on s.id = l.site_id where l.id = p_lot),
    'du', p_du, 'au', p_au,
    'effectif', (select count(*) from suivi_bovins where lot_id = p_lot),
    'bovins_peses', (select count(distinct p.bovin_id) from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id
                     where b.lot_id = p_lot and p.date_pesee between p_du and p_au),
    'pesees', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'boucle', b.boucle, 'poids_kg', p.poids_kg,
                 'date_pesee', p.date_pesee, 'auteur', pr.nom, 'recue_le', p.recue_le) order by p.date_pesee desc, b.boucle)
               from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id join suivi_profils pr on pr.id = p.auteur_id
               where b.lot_id = p_lot and p.date_pesee between p_du and p_au), '[]'::jsonb),
    'non_peses', coalesce((select jsonb_agg(b.boucle order by b.boucle) from suivi_bovins b
               where b.lot_id = p_lot and not exists (select 1 from suivi_pesees p where p.bovin_id = b.id and p.date_pesee between p_du and p_au)), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- Chantiers visibles (DG : tous ; directeur : les siens) avec tout ce qu'il
-- faut pour la fiche et la météo.
create or replace function public.suivi_chantiers()
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'nom', c.nom, 'objectif', c.objectif,
    'directeur', jsonb_build_object('id', d.id, 'nom', d.nom),
    'sites', coalesce((select jsonb_agg(s.nom order by s.nom) from suivi_chantier_sites cs join suivi_sites s on s.id = cs.site_id where cs.chantier_id = c.id), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'libelle', l.libelle,
              'tetes', (select count(*) from suivi_bovins b where b.lot_id = l.id)) order by l.code)
            from suivi_lots l where l.chantier_id = c.id), '[]'::jsonb),
    'taches', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nom', t.nom, 'responsable', t.responsable, 'livrable', t.livrable,
              'echeance', t.echeance, 'critique', t.critique, 'validee', t.validee, 'avancement', t.avancement, 'maj_le', t.maj_le) order by t.ordre, t.echeance)
            from suivi_taches t where t.chantier_id = c.id), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(x order by x->>'cree_le' desc) from (
              select jsonb_build_object('id', p.id, 'date', p.date_point, 'cree_le', p.cree_le, 'tenable', p.tenable,
                     'avance', p.avance, 'bloque', p.bloque, 'auteur', pr.nom) x
              from suivi_points p join suivi_profils pr on pr.id = p.auteur_id
              where p.chantier_id = c.id order by p.cree_le desc limit 10) t), '[]'::jsonb),
    'blocages', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'tache_id', b.tache_id, 'cause', b.cause, 'critique', b.critique,
              'decision_attendue', b.decision_attendue, 'echeance_decision', b.echeance_decision, 'statut', b.statut,
              'signale_par', ps.nom, 'signale_le', b.signale_le, 'decision', b.decision, 'decide_par', pd.nom, 'decide_le', b.decide_le,
              'leve_par', pl.nom, 'leve_le', b.leve_le, 'leve_commentaire', b.leve_commentaire) order by b.signale_le desc)
            from suivi_blocages b
            join suivi_profils ps on ps.id = b.signale_par
            left join suivi_profils pd on pd.id = b.decide_par
            left join suivi_profils pl on pl.id = b.leve_par
            where b.chantier_id = c.id), '[]'::jsonb),
    'journal', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
              select jsonb_build_object('at', j.at, 'type', j.type, 'texte', j.texte, 'auteur', pj.nom) x
              from suivi_journal j left join suivi_profils pj on pj.id = j.auteur_id
              where j.chantier_id = c.id order by j.at desc limit 30) t), '[]'::jsonb)
  ) order by c.nom), '[]'::jsonb)
  from suivi_chantiers c left join suivi_profils d on d.id = c.directeur_id
$$;

-- Mise à jour d'une grande tâche par le directeur, avec point d'avancement et,
-- si besoin, signalement d'un blocage et de la décision attendue de la DG.
create or replace function public.suivi_point_chantier(
  p_chantier uuid, p_tache uuid, p_avancement integer, p_validee boolean, p_tenable public.suivi_tenable,
  p_avance text default '', p_cause text default null, p_decision_attendue text default null,
  p_echeance_decision date default null)
returns jsonb language plpgsql volatile security invoker set search_path = public as $$
declare v_blocage uuid; v_cause text := btrim(coalesce(p_cause, ''));
begin
  if not suivi_dirige(p_chantier) then
    raise exception 'Seul le directeur du chantier peut faire le point.' using errcode = '42501';
  end if;
  if p_tache is not null then
    update suivi_taches set avancement = p_avancement, validee = coalesce(p_validee, validee)
    where id = p_tache and chantier_id = p_chantier;
    if not found then raise exception 'Tâche introuvable dans ce chantier.'; end if;
  end if;
  if v_cause <> '' then
    if btrim(coalesce(p_decision_attendue, '')) = '' then raise exception 'Précisez la décision attendue de la DG.'; end if;
    if p_echeance_decision is null then raise exception 'Indiquez la date limite de la décision.'; end if;
  end if;
  insert into suivi_points (chantier_id, tache_id, auteur_id, tenable, avance, bloque)
  values (p_chantier, p_tache, auth.uid(), p_tenable, btrim(coalesce(p_avance, '')), v_cause);
  if v_cause <> '' then
    insert into suivi_blocages (chantier_id, tache_id, cause, critique, decision_attendue, echeance_decision, signale_par)
    values (p_chantier, p_tache, v_cause, p_tenable = 'rouge', btrim(p_decision_attendue), p_echeance_decision, auth.uid())
    returning id into v_blocage;
  end if;
  return jsonb_build_object('ok', true, 'blocage_id', v_blocage);
end $$;

create or replace function public.suivi_decider(p_blocage uuid, p_decision text)
returns jsonb language plpgsql volatile security invoker set search_path = public as $$
begin
  update suivi_blocages set decision = btrim(coalesce(p_decision, '')), statut = 'decide' where id = p_blocage;
  if not found then raise exception 'Blocage introuvable ou non autorisé.' using errcode = '42501'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.suivi_lever_blocage(p_blocage uuid, p_commentaire text default '')
returns jsonb language plpgsql volatile security invoker set search_path = public as $$
begin
  update suivi_blocages set statut = 'leve', leve_commentaire = nullif(btrim(coalesce(p_commentaire, '')), '') where id = p_blocage;
  if not found then raise exception 'Blocage introuvable ou non autorisé.' using errcode = '42501'; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.suivi_moi(), public.suivi_site(uuid),
  public.suivi_enregistrer_pesee(uuid, uuid, text, numeric, date, timestamptz),
  public.suivi_pesees_lot(uuid, date, date), public.suivi_chantiers(),
  public.suivi_point_chantier(uuid, uuid, integer, boolean, public.suivi_tenable, text, text, text, date),
  public.suivi_decider(uuid, text), public.suivi_lever_blocage(uuid, text)
  from public, anon;
grant execute on function public.suivi_moi(), public.suivi_site(uuid),
  public.suivi_enregistrer_pesee(uuid, uuid, text, numeric, date, timestamptz),
  public.suivi_pesees_lot(uuid, date, date), public.suivi_chantiers(),
  public.suivi_point_chantier(uuid, uuid, integer, boolean, public.suivi_tenable, text, text, text, date),
  public.suivi_decider(uuid, text), public.suivi_lever_blocage(uuid, text)
  to authenticated;
