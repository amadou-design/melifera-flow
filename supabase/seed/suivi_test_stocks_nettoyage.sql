-- =====================================================================
-- SUPPRESSION DES DONNÉES DE TEST — stocks d'aliment et de viande.
-- Retire uniquement ce qui est marqué TEST (note « [TEST] » et bœufs
-- abattus « TEST-A… » créés pour la découpe). Les vraies saisies ne sont
-- pas touchées. Une seule transaction, réexécutable.
-- =====================================================================
alter table public.suivi_stock_aliment_mvts disable trigger suivi_stock_aliment_garde;
alter table public.suivi_viande_mvts disable trigger suivi_viande_mvts_garde;
delete from public.suivi_stock_aliment_mvts where note like '[TEST]%';
delete from public.suivi_viande_mvts where note like '[TEST]%';
alter table public.suivi_stock_aliment_mvts enable trigger suivi_stock_aliment_garde;
alter table public.suivi_viande_mvts enable trigger suivi_viande_mvts_garde;
delete from public.suivi_bovins b where b.boucle like 'TEST-A%'
  and not exists (select 1 from public.suivi_pesees p where p.bovin_id = b.id)
  and not exists (select 1 from public.suivi_rations r where r.bovin_id = b.id);

select (select count(*) from public.suivi_stock_aliment_mvts where note like '[TEST]%') as aliment_test_restant,
       (select count(*) from public.suivi_viande_mvts where note like '[TEST]%') as viande_test_restante;
