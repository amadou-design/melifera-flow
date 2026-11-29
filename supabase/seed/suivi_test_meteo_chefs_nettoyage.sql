-- Retire les données du test « Météo des chefs » (chef de test et ses 4 chantiers).
-- Les déclencheurs de protection (journal immuable, blocage non supprimable)
-- sont suspendus le temps de cette transaction uniquement.
begin;
set local session_replication_role = replica;
delete from public.suivi_journal where chantier_id::text like 'c0000000-0000-4000-8000-0000000000e%';
delete from public.suivi_blocages where chantier_id::text like 'c0000000-0000-4000-8000-0000000000e%';
delete from public.suivi_points where chantier_id::text like 'c0000000-0000-4000-8000-0000000000e%';
delete from public.suivi_taches where chantier_id::text like 'c0000000-0000-4000-8000-0000000000e%';
delete from public.suivi_chantiers where id::text like 'c0000000-0000-4000-8000-0000000000e%';
delete from public.suivi_roles where user_id = 'a0000000-0000-4000-8000-0000000000e0';
delete from public.suivi_profils where id = 'a0000000-0000-4000-8000-0000000000e0';
delete from auth.identities where user_id = 'a0000000-0000-4000-8000-0000000000e0';
delete from auth.users where id = 'a0000000-0000-4000-8000-0000000000e0';
commit;
