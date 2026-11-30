-- Retire tous les chantiers de test (« TEST — … » et anciens « TEST animation … »)
-- et les profils de test créés à la place des chefs. Les vrais profils restent.
begin;
set local session_replication_role = replica;
create temp table _test_chantiers on commit drop as
  select id from public.suivi_chantiers
   where objectif = 'Chantier de test (aperçu des météos)' or id::text like 'c7000000-0000-4000-8000-%';
delete from public.suivi_journal where chantier_id in (select id from _test_chantiers);
delete from public.suivi_blocages where chantier_id in (select id from _test_chantiers);
delete from public.suivi_points where chantier_id in (select id from _test_chantiers);
delete from public.suivi_taches where chantier_id in (select id from _test_chantiers);
delete from public.suivi_chantier_sites where chantier_id in (select id from _test_chantiers);
delete from public.suivi_chantiers where id in (select id from _test_chantiers);
create temp table _test_profils on commit drop as
  select id from public.suivi_profils
   where fonction like '%(profil de test)%' and (nom like '% (TEST)');
delete from public.suivi_roles where user_id in (select id from _test_profils);
delete from public.suivi_profils where id in (select id from _test_profils);
delete from auth.users where id in (select id from _test_profils);
commit;
