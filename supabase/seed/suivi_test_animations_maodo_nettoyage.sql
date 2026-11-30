-- Retire les 5 chantiers « TEST animation » (et le profil fictif s'il a été créé).
begin;
set local session_replication_role = replica;
delete from public.suivi_journal where chantier_id::text like 'c7000000-0000-4000-8000-%';
delete from public.suivi_blocages where chantier_id::text like 'c7000000-0000-4000-8000-%';
delete from public.suivi_points where chantier_id::text like 'c7000000-0000-4000-8000-%';
delete from public.suivi_taches where chantier_id::text like 'c7000000-0000-4000-8000-%';
delete from public.suivi_chantier_sites where chantier_id::text like 'c7000000-0000-4000-8000-%';
delete from public.suivi_chantiers where id::text like 'c7000000-0000-4000-8000-%';
delete from public.suivi_roles where user_id = 'a7000000-0000-4000-8000-000000000001';
delete from public.suivi_profils where id = 'a7000000-0000-4000-8000-000000000001';
delete from auth.users where id = 'a7000000-0000-4000-8000-000000000001';
commit;
