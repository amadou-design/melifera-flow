create or replace function public.suivi_activer_compte()
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mail text;
  confirme timestamptz;
  inv suivi_invitations%rowtype;
begin
  if uid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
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
revoke all on function public.suivi_activer_compte() from public, anon;
grant execute on function public.suivi_activer_compte() to authenticated;
