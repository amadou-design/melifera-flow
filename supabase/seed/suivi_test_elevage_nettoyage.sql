-- =====================================================================
-- SUPPRESSION DES DONNÉES DE TEST — élevage.
-- Retire uniquement ce qui est marqué TEST (boucles et enclos « TEST-… »,
-- ouvriers « TEST … ») avec leurs pesées et distributions. Les vraies
-- données ne sont pas touchées. Une seule transaction, réexécutable.
-- =====================================================================
create temp table _test_bovins on commit drop as
  select id from public.suivi_bovins where boucle like 'TEST-%';
create temp table _test_lots on commit drop as
  select id from public.suivi_lots where code like 'TEST-%';

alter table public.suivi_pesees disable trigger suivi_pesees_garde;
alter table public.suivi_rations disable trigger suivi_rations_garde;

delete from public.suivi_rations
  where lot_id in (select id from _test_lots)
     or bovin_id in (select id from _test_bovins)
     or repartie_sur && array(select id from _test_bovins);
delete from public.suivi_pesees where bovin_id in (select id from _test_bovins);
delete from public.suivi_bovins where id in (select id from _test_bovins);
delete from public.suivi_lots l where l.id in (select id from _test_lots)
  and not exists (select 1 from public.suivi_bovins b where b.lot_id = l.id);
delete from public.suivi_ouvriers where nom like 'TEST %';

alter table public.suivi_pesees enable trigger suivi_pesees_garde;
alter table public.suivi_rations enable trigger suivi_rations_garde;

select (select count(*) from public.suivi_bovins where boucle like 'TEST-%') as bovins_test_restants;
