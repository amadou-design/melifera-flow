create or replace function public.suivi_activer_invitation(p_uid uuid)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  mail text;
  confirme timestamptz;
  inv suivi_invitations%rowtype;
begin
  if p_uid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_uid::text, 0));
  if exists (select 1 from suivi_profils where id = p_uid) then return false; end if;
  select email, email_confirmed_at into mail, confirme from auth.users where id = p_uid;
  if mail is null or confirme is null then return false; end if;
  select * into inv from suivi_invitations
    where lower(email) = lower(mail) and user_id is null for update;
  if inv.id is null then return false; end if;
  insert into suivi_profils (id, nom, fonction, activites) values (p_uid, inv.nom, inv.fonction, inv.activites);
  insert into suivi_roles (user_id, role)
    select p_uid, r::suivi_role from unnest(inv.roles) r on conflict do nothing;
  insert into suivi_affectations (user_id, site_id)
    select p_uid, s from unnest(inv.sites) s on conflict do nothing;
  update suivi_invitations set user_id = p_uid, active_le = now() where id = inv.id;
  return true;
end $$;
revoke all on function public.suivi_activer_invitation(uuid) from public, anon, authenticated;

create or replace function public.suivi_activer_comptes_en_attente()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  u uuid;
  n integer := 0;
begin
  for u in
    select au.id from auth.users au
      join suivi_invitations i on lower(i.email) = lower(au.email) and i.user_id is null
     where au.email_confirmed_at is not null
  loop
    if suivi_activer_invitation(u) then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function public.suivi_activer_comptes_en_attente() from public, anon, authenticated;

create or replace function public.suivi_activer_compte()
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  return suivi_activer_invitation(auth.uid());
end $$;
revoke all on function public.suivi_activer_compte() from public, anon;
grant execute on function public.suivi_activer_compte() to authenticated;

create or replace function public.suivi_referentiel()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not suivi_a_role('dg') then
    raise exception 'Réservé à la Direction générale.' using errcode = '42501';
  end if;
  perform suivi_activer_comptes_en_attente();
  return jsonb_build_object(
    'directeurs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom, 'activites', to_jsonb(p.activites)) order by p.nom)
                   from suivi_profils p where exists (select 1 from suivi_roles r where r.user_id = p.id and r.role = 'directeur')), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nom', s.nom) order by s.nom) from suivi_sites s), '[]'::jsonb));
end $$;
revoke all on function public.suivi_referentiel() from public, anon;
grant execute on function public.suivi_referentiel() to authenticated;

create or replace function public.suivi_equipe()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not (suivi_a_role('directeur') or suivi_a_role('dg')) then
    raise exception 'Réservé aux directeurs et à la Direction générale.' using errcode = '42501';
  end if;
  perform suivi_activer_comptes_en_attente();
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom, 'fonction', p.fonction) order by p.nom)
                   from suivi_profils p
                   where not exists (select 1 from suivi_roles r where r.user_id = p.id and r.role::text = 'president')),
                  '[]'::jsonb);
end $$;
revoke all on function public.suivi_equipe() from public, anon;
grant execute on function public.suivi_equipe() to authenticated;

select public.suivi_activer_comptes_en_attente() as comptes_actives;