-- Organisation réelle : reprise de 20261130100000_suivi_organisation_reelle.sql
-- avec droits accordés avant RLS et identifiant d'invitation sans lien vers auth.users.
create table if not exists public.suivi_activites (
  id text primary key,
  nom text not null,
  description text not null default '',
  ordre integer not null default 100
);
grant select on public.suivi_activites to authenticated;
grant all on public.suivi_activites to service_role;
alter table public.suivi_activites enable row level security;
revoke all on public.suivi_activites from anon;
revoke insert, update, delete on public.suivi_activites from authenticated;
drop policy if exists suivi_activites_lecture on public.suivi_activites;
create policy suivi_activites_lecture on public.suivi_activites for select to authenticated using (true);

insert into public.suivi_activites (id, nom, description, ordre) values
  ('valorisation', 'Valorisation', 'Abattage, carcasses et vente des bœufs ; volaille : déplumage et vente', 1),
  ('embouche', 'Embouche et agriculture', 'Entretien des bêtes d''embouche, cultures de maralfalfa', 2),
  ('genie_civil', 'Génie civil et sentiers', 'Constructions, aménagements et sentiers du site', 3),
  ('immobilier', 'Commercialisation immobilière', 'Location et vente des biens immobiliers (Airbnb de Melifera)', 4),
  ('finance', 'Finance et trésorerie', 'Trésorerie, dépenses, factures et achats', 5),
  ('logistique', 'Logistique', 'Livraison des viandes aux boucheries, collecte et suivi des recettes par bœuf', 6),
  ('autres', 'Autres activités', '', 99)
on conflict (id) do update set nom = excluded.nom, description = excluded.description, ordre = excluded.ordre;

alter table public.suivi_chantiers drop constraint if exists suivi_chantiers_activite_check;
update public.suivi_chantiers set activite = case activite
    when 'ensilage' then 'embouche'
    when 'abattoir' then 'valorisation'
    when 'ventes' then 'valorisation'
    when 'aviculture' then 'valorisation'
    when 'foncier' then 'autres'
    else activite end
  where activite in ('ensilage', 'abattoir', 'ventes', 'aviculture', 'foncier');
alter table public.suivi_chantiers drop constraint if exists suivi_chantiers_activite_fkey;
alter table public.suivi_chantiers add constraint suivi_chantiers_activite_fkey
  foreign key (activite) references public.suivi_activites(id);
create index if not exists suivi_chantiers_activite_idx on public.suivi_chantiers (activite);
create index if not exists suivi_chantiers_cree_par_idx on public.suivi_chantiers (cree_par);
alter table public.suivi_profils add column if not exists activites text[] not null default '{}';

create table if not exists public.suivi_invitations (
  id text primary key,
  nom text not null,
  fonction text not null default '',
  email text,
  roles text[] not null default '{}'
    check (roles <@ array['chef_site', 'directeur', 'dg', 'president']::text[]),
  activites text[] not null default '{}',
  sites uuid[] not null default '{}',
  user_id uuid unique,
  active_le timestamptz
);
grant all on public.suivi_invitations to service_role;
alter table public.suivi_invitations enable row level security;
revoke all on public.suivi_invitations from anon, authenticated;
create unique index if not exists suivi_invitations_email_idx
  on public.suivi_invitations (lower(email)) where email is not null;

insert into public.suivi_invitations (id, nom, fonction, roles, activites) values
  ('isseu-cisse', 'Isseu Cissé', 'CEO — pilote le projet et les équipes du site', array['dg'], '{}'),
  ('omar-cisse', 'Omar Cissé', 'Président du groupe', array['president'], '{}'),
  ('gora-faye', 'Gora Faye', 'Responsable valorisation (abattage, carcasses, ventes, volaille)', array['directeur'], array['valorisation']),
  ('maodo-wandianga', 'Maodo Wandianga', 'Responsable embouche et agriculture', array['directeur'], array['embouche']),
  ('boubacar-wandianga', 'Boubacar Wandianga', 'Génie civil et sentiers', array['directeur'], array['genie_civil']),
  ('bertrand-moliere', 'Bertrand Molière', 'Génie civil et sentiers', array['directeur'], array['genie_civil']),
  ('dado-wandianga', 'Dado Wandianga', 'Commercialisation immobilière (Airbnb)', array['directeur'], array['immobilier']),
  ('amoul-goudiaby', 'Amoul Goudiaby', 'Finance et trésorerie (dépenses, factures, achats)', array['directeur'], array['finance']),
  ('souleymane-wandianga', 'Souleymane Wandianga', 'Logistique (livraisons, recettes par bœuf)', array['directeur'], array['logistique'])
on conflict (id) do nothing;

create or replace function public.suivi_est_president()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from suivi_roles where user_id = (select auth.uid()) and role::text = 'president')
$$;
create or replace function public.suivi_voit_tout()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or suivi_est_president()
$$;
create or replace function public.suivi_voit_chantier(p_chantier uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or suivi_dirige(p_chantier)
$$;
create or replace function public.suivi_voit_lot(p_lot uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or exists (
    select 1 from suivi_lots l
    where l.id = p_lot
      and (suivi_est_chef_de(l.site_id) or (l.chantier_id is not null and suivi_dirige(l.chantier_id)))
  )
$$;
create or replace function public.suivi_voit_bovin(p_bovin uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or exists (
    select 1 from suivi_bovins b
    left join suivi_lots l on l.id = b.lot_id
    where b.id = p_bovin
      and (suivi_est_chef_de(b.site_id) or (l.chantier_id is not null and suivi_dirige(l.chantier_id)))
  )
$$;
create or replace function public.suivi_voit_site(p_site uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout()
      or suivi_est_chef_de(p_site)
      or exists (select 1 from suivi_chantier_sites cs where cs.site_id = p_site and suivi_dirige(cs.chantier_id))
      or exists (select 1 from suivi_lots l where l.site_id = p_site and l.chantier_id is not null and suivi_dirige(l.chantier_id))
$$;
create or replace function public.suivi_voit_profil(p_profil uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_profil = auth.uid()
    or public.suivi_voit_tout()
    or exists (select 1 from suivi_affectations a join suivi_affectations b on b.site_id = a.site_id
               where a.user_id = auth.uid() and b.user_id = p_profil)
    or exists (select 1 from suivi_chantiers c where c.directeur_id = p_profil and public.suivi_voit_chantier(c.id))
    or exists (select 1 from suivi_points x where x.auteur_id = p_profil and public.suivi_voit_chantier(x.chantier_id))
    or exists (select 1 from suivi_journal j where j.auteur_id = p_profil and public.suivi_voit_chantier(j.chantier_id))
    or exists (select 1 from suivi_blocages k where p_profil in (k.signale_par, k.decide_par, k.leve_par) and public.suivi_voit_chantier(k.chantier_id))
    or exists (select 1 from suivi_pesees s where s.auteur_id = p_profil and public.suivi_voit_bovin(s.bovin_id))
$$;
drop policy if exists suivi_roles_lecture on public.suivi_roles;
create policy suivi_roles_lecture on public.suivi_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.suivi_voit_tout()));
drop policy if exists suivi_affectations_lecture on public.suivi_affectations;
create policy suivi_affectations_lecture on public.suivi_affectations for select to authenticated
  using (user_id = (select auth.uid()) or (select public.suivi_voit_tout()));
revoke all on function public.suivi_est_president(), public.suivi_voit_tout() from public, anon;
grant execute on function public.suivi_est_president(), public.suivi_voit_tout() to authenticated;

create or replace function public.suivi_activites_responsables()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_voit_tout() then
    raise exception 'Réservé à la Direction générale et au Président.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'nom', a.nom, 'description', a.description,
      'responsables', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom) order by p.nom)
        from suivi_profils p where a.id = any (p.activites)), '[]'::jsonb),
      'prevus', coalesce((
        select jsonb_agg(i.nom order by i.nom) from suivi_invitations i
        where a.id = any (i.activites) and i.user_id is null), '[]'::jsonb)
    ) order by a.ordre) from suivi_activites a), '[]'::jsonb);
end $$;
create or replace function public.suivi_referentiel()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_a_role('dg') then
    raise exception 'Réservé à la Direction générale.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'directeurs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom, 'activites', to_jsonb(p.activites)) order by p.nom)
                   from suivi_profils p where exists (select 1 from suivi_roles r where r.user_id = p.id and r.role = 'directeur')), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nom', s.nom) order by s.nom) from suivi_sites s), '[]'::jsonb));
end $$;
create or replace function public.suivi_verifier_chantier(
  p_nom text, p_activite text, p_directeur uuid, p_date_fin date, p_sites uuid[])
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_a_role('dg') then
    raise exception 'Seule la Direction générale crée ou modifie un chantier.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_nom, '')) = '' then raise exception 'Donnez un nom au chantier.'; end if;
  if p_activite is null or not exists (select 1 from suivi_activites where id = p_activite) then
    raise exception 'Choisissez l''activité du chantier.';
  end if;
  if p_directeur is null or not exists (select 1 from suivi_roles where user_id = p_directeur and role = 'directeur') then
    raise exception 'Le directeur choisi n''a pas le rôle de directeur de chantier.';
  end if;
  if p_date_fin is null then raise exception 'Indiquez la date finale du chantier.'; end if;
  if exists (select 1 from unnest(coalesce(p_sites, '{}')) s where not exists (select 1 from suivi_sites where id = s)) then
    raise exception 'Site inconnu.';
  end if;
end $$;
revoke all on function public.suivi_verifier_chantier(text, text, uuid, date, uuid[]) from public, anon, authenticated;

create or replace function public.suivi_activer_compte()
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mail text;
  confirme timestamptz;
  inv suivi_invitations%rowtype;
begin
  if uid is null then return false; end if;
  if exists (select 1 from suivi_profils where id = uid) then return false; end if;
  select email, email_confirmed_at into mail, confirme from auth.users where id = uid;
  if mail is null or confirme is null then return false; end if;
  select * into inv from suivi_invitations
    where lower(email) = lower(mail) and user_id is null for update;
  if inv.id is null then return false; end if;
  insert into suivi_profils (id, nom, fonction, activites) values (uid, inv.nom, inv.fonction, inv.activites);
  insert into suivi_roles (user_id, role)
    select uid, r::suivi_role from unnest(inv.roles) r on conflict do nothing;
  insert into suivi_affectations (user_id, site_id)
    select uid, s from unnest(inv.sites) s on conflict do nothing;
  update suivi_invitations set user_id = uid, active_le = now() where id = inv.id;
  return true;
end $$;
revoke all on function public.suivi_activites_responsables(), public.suivi_activer_compte() from public, anon;
grant execute on function public.suivi_activites_responsables(), public.suivi_activer_compte(), public.suivi_referentiel() to authenticated;
