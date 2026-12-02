-- =====================================================================
-- RETIRER TOUTES LES DONNÉES TEST (à coller une fois dans Lovable).
--
-- Regroupe en un seul script les nettoyages précédents :
--   1. stocks : mouvements « [TEST] » et bœufs abattus « TEST-A… » ;
--   2. élevage : animaux et enclos « TEST-… », ouvriers « TEST … », avec
--      leurs pesées et distributions (les 100 bovins de test compris) ;
--   3. chantiers de test : « TEST — … » (aperçu des météos), animations
--      météo de Maodo, chef de test « Météo des chefs » ;
--   4. comptes fictifs @demo.melifera.test / @exemple.test, leurs
--      chantiers, sites fictifs (Jolofira, Ngazobil, Sandiara), requêtes
--      d'achat de test du 29/11.
--
-- Ne touche pas : comptes réels, vrais chantiers, vraies saisies, résultats
-- mensuels de l'embouche, objectifs de production.
-- Les gardes (pesées, blocages, journal…) sont suspendues pendant le script
-- puis remises. Une seule transaction : en cas d'erreur, rien n'est supprimé.
-- Réexécutable : un second passage ne supprime plus rien.
-- =====================================================================

-- 1. Stocks (si le module stocks est installé) ---------------------------
do $$
begin
  if to_regclass('public.suivi_stock_aliment_mvts') is not null then
    alter table public.suivi_stock_aliment_mvts disable trigger suivi_stock_aliment_garde;
    alter table public.suivi_viande_mvts disable trigger suivi_viande_mvts_garde;
    delete from public.suivi_stock_aliment_mvts where note like '[TEST]%';
    delete from public.suivi_viande_mvts where note like '[TEST]%';
    alter table public.suivi_stock_aliment_mvts enable trigger suivi_stock_aliment_garde;
    alter table public.suivi_viande_mvts enable trigger suivi_viande_mvts_garde;
  end if;
end $$;

-- 2. Élevage ---------------------------------------------------------------
create temp table _t_bovins on commit drop as
  select id from public.suivi_bovins where boucle like 'TEST-%';
create temp table _t_lots on commit drop as
  select id from public.suivi_lots where code like 'TEST-%';

alter table public.suivi_pesees disable trigger suivi_pesees_garde;
do $$
begin
  if to_regclass('public.suivi_rations') is not null then
    alter table public.suivi_rations disable trigger suivi_rations_garde;
    delete from public.suivi_rations
      where lot_id in (select id from _t_lots)
         or bovin_id in (select id from _t_bovins)
         or repartie_sur && array(select id from _t_bovins);
    alter table public.suivi_rations enable trigger suivi_rations_garde;
    delete from public.suivi_ouvriers where nom like 'TEST %';
  end if;
end $$;
delete from public.suivi_pesees where bovin_id in (select id from _t_bovins);
delete from public.suivi_bovins where id in (select id from _t_bovins);
delete from public.suivi_lots l where l.id in (select id from _t_lots)
  and not exists (select 1 from public.suivi_bovins b where b.lot_id = l.id);

-- 3 et 4. Comptes fictifs, chantiers de test, sites fictifs ---------------
create temp table _t_comptes on commit drop as
  select id from auth.users
  where lower(email) like '%@demo.melifera.test' or lower(email) like '%@exemple.test'
     or id = 'a0000000-0000-4000-8000-0000000000e0'
  union
  select id from public.suivi_profils
  where fonction like '%(profil de test)%' and nom like '% (TEST)';

create temp table _t_sites on commit drop as
  select id from public.suivi_sites where id::text like 'b0000000-0000-4000-8000-%';

create temp table _t_chantiers on commit drop as
  select id from public.suivi_chantiers c
  where c.cree_par is null
     or c.cree_par in (select id from _t_comptes)
     or c.directeur_id in (select id from _t_comptes)
     or c.id::text like 'c0000000-0000-4000-8000-%'
     or c.id::text like 'c7000000-0000-4000-8000-%'
     or c.objectif = 'Chantier de test (aperçu des météos)'
     or c.nom like 'TEST —%'
     or c.nom like 'TEST météo —%';

create temp table _t_lots2 on commit drop as
  select id from public.suivi_lots
  where chantier_id in (select id from _t_chantiers) or site_id in (select id from _t_sites);
create temp table _t_bovins2 on commit drop as
  select id from public.suivi_bovins
  where lot_id in (select id from _t_lots2) or site_id in (select id from _t_sites);

alter table public.suivi_blocages disable trigger suivi_blocages_garde;
alter table public.suivi_journal disable trigger suivi_journal_immuable;
alter table public.requests disable trigger requests_guard_procedure;

do $$
begin
  if to_regclass('public.suivi_rations') is not null then
    alter table public.suivi_rations disable trigger suivi_rations_garde;
    delete from public.suivi_rations
      where bovin_id in (select id from _t_bovins2) or lot_id in (select id from _t_lots2)
         or site_id in (select id from _t_sites) or auteur_id in (select id from _t_comptes);
    alter table public.suivi_rations enable trigger suivi_rations_garde;
    delete from public.suivi_ouvriers where site_id in (select id from _t_sites);
  end if;
  if to_regclass('public.suivi_production') is not null then
    delete from public.suivi_production
      where site_id in (select id from _t_sites) or auteur_id in (select id from _t_comptes);
    update public.suivi_objectifs set maj_par = null where maj_par in (select id from _t_comptes);
    delete from public.suivi_objectifs where site_id in (select id from _t_sites);
  end if;
end $$;

delete from public.suivi_pesees
  where bovin_id in (select id from _t_bovins2)
     or site_id in (select id from _t_sites)
     or auteur_id in (select id from _t_comptes);
delete from public.suivi_bovins where id in (select id from _t_bovins2);
delete from public.suivi_lots where id in (select id from _t_lots2);
delete from public.suivi_blocages where chantier_id in (select id from _t_chantiers);
delete from public.suivi_points where chantier_id in (select id from _t_chantiers);
delete from public.suivi_journal where chantier_id in (select id from _t_chantiers);
delete from public.suivi_taches where chantier_id in (select id from _t_chantiers);
delete from public.suivi_chantier_sites
  where chantier_id in (select id from _t_chantiers) or site_id in (select id from _t_sites);
delete from public.suivi_chantiers where id in (select id from _t_chantiers);
delete from public.suivi_affectations where site_id in (select id from _t_sites);
delete from public.suivi_sites where id in (select id from _t_sites);

-- Comptes : profil (rôles et affectations suivent), puis compte de connexion.
delete from public.suivi_roles where user_id in (select id from _t_comptes);
delete from public.suivi_profils where id in (select id from _t_comptes);
update public.suivi_invitations set user_id = null, active_le = null
  where user_id in (select id from _t_comptes);
delete from auth.identities where user_id in (select id from _t_comptes);
delete from auth.users where id in (select id from _t_comptes);

-- Secteur « Autres activités » : retiré s'il ne porte plus aucun chantier.
delete from public.suivi_activites a
  where a.id = 'autres' and not exists (select 1 from public.suivi_chantiers c where c.activite = a.id);

-- Achats : requêtes de test du 29/11 rattachées aux anciennes BU fictives.
delete from public.requests
  where business_unit_id in ('bu-apic', 'bu-trans', 'bu-com', 'bu-log', 'bu-sg')
    and created_at < '2026-11-30'
    and status = 'rejetee_ajournee';

alter table public.suivi_pesees enable trigger suivi_pesees_garde;
alter table public.suivi_blocages enable trigger suivi_blocages_garde;
alter table public.suivi_journal enable trigger suivi_journal_immuable;
alter table public.requests enable trigger requests_guard_procedure;

-- Contrôle : ce qui reste (tout doit être à 0 sauf les lignes « réel »).
select 'bovins TEST restants' as quoi, count(*)::text as detail from public.suivi_bovins where boucle like 'TEST-%'
union all
select 'chantiers TEST restants', count(*)::text from public.suivi_chantiers
  where nom like 'TEST%' or objectif = 'Chantier de test (aperçu des météos)'
union all
select 'comptes fictifs restants', count(*)::text from auth.users
  where lower(email) like '%@demo.melifera.test' or lower(email) like '%@exemple.test'
union all
select 'réel : personnes', string_agg(p.nom, ', ' order by p.nom) from public.suivi_profils p
union all
select 'réel : chantiers', count(*)::text from public.suivi_chantiers
union all
select 'réel : bovins au registre', count(*)::text from public.suivi_bovins
union all
select 'réel : sites', string_agg(nom, ', ' order by nom) from public.suivi_sites;
