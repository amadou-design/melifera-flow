-- =====================================================================
-- Retirer toutes les données fictives de la base réelle (à coller une fois
-- dans Lovable, puis Publish).
--
-- Après ce script, il ne reste que l'organisation réelle :
--   - les six secteurs (valorisation, embouche et agriculture, génie civil
--     et sentiers, commercialisation immobilière, finance et trésorerie,
--     logistique) ; le secteur « Autres activités » est retiré ;
--   - les comptes réels et les personnes prévues (suivi_invitations).
--
-- Sont supprimés :
--   - les comptes fictifs @demo.melifera.test (Ousmane Ba, Fatou Diallo,
--     Ibrahima Faye, Moussa Sarr, « Direction générale », « Présidence ») et
--     tout compte de test @exemple.test ;
--   - les chantiers créés ou dirigés par ces comptes, avec leurs tâches,
--     points, blocages, journal, lots, bovins et pesées ;
--   - les trois sites fictifs (Jolofira, Ngazobil, Sandiara) ;
--   - les 7 requêtes d'achat de test du 29/11 (toutes rejetées, BU fictive).
--
-- Les gardes (pesées, blocages, journal, requêtes) interdisent normalement
-- toute suppression : elles sont suspendues le temps du script et remises à
-- la fin. Tout se fait dans une seule transaction : en cas d'erreur, rien
-- n'est supprimé. Réexécutable : un second passage ne supprime plus rien.
-- Ne pas exécuter sur une base de test (elle perdrait ses données fictives).
-- =====================================================================

create temp table _faux_comptes on commit drop as
  select id from auth.users
  where lower(email) like '%@demo.melifera.test' or lower(email) like '%@exemple.test';

create temp table _faux_sites on commit drop as
  select id from public.suivi_sites
  where id::text like 'b0000000-0000-4000-8000-%';

create temp table _faux_chantiers on commit drop as
  select id from public.suivi_chantiers c
  where c.cree_par is null
     or c.cree_par in (select id from _faux_comptes)
     or c.directeur_id in (select id from _faux_comptes)
     or c.id::text like 'c0000000-0000-4000-8000-%';

create temp table _faux_lots on commit drop as
  select id from public.suivi_lots
  where chantier_id in (select id from _faux_chantiers) or site_id in (select id from _faux_sites);

create temp table _faux_bovins on commit drop as
  select id from public.suivi_bovins
  where lot_id in (select id from _faux_lots) or site_id in (select id from _faux_sites);

alter table public.suivi_pesees disable trigger suivi_pesees_garde;
alter table public.suivi_blocages disable trigger suivi_blocages_garde;
alter table public.suivi_journal disable trigger suivi_journal_immuable;
alter table public.requests disable trigger requests_guard_procedure;

delete from public.suivi_pesees
  where bovin_id in (select id from _faux_bovins)
     or site_id in (select id from _faux_sites)
     or auteur_id in (select id from _faux_comptes);
delete from public.suivi_bovins where id in (select id from _faux_bovins);
delete from public.suivi_lots where id in (select id from _faux_lots);
delete from public.suivi_blocages where chantier_id in (select id from _faux_chantiers);
delete from public.suivi_points where chantier_id in (select id from _faux_chantiers);
delete from public.suivi_journal where chantier_id in (select id from _faux_chantiers);
delete from public.suivi_taches where chantier_id in (select id from _faux_chantiers);
delete from public.suivi_chantier_sites
  where chantier_id in (select id from _faux_chantiers) or site_id in (select id from _faux_sites);
delete from public.suivi_chantiers where id in (select id from _faux_chantiers);
delete from public.suivi_affectations where site_id in (select id from _faux_sites);
delete from public.suivi_sites where id in (select id from _faux_sites);

-- Comptes fictifs : profil (rôles et affectations suivent), puis compte de connexion.
delete from public.suivi_profils where id in (select id from _faux_comptes);
update public.suivi_invitations set user_id = null, active_le = null
  where user_id in (select id from _faux_comptes);
delete from auth.users where id in (select id from _faux_comptes);

-- Secteur « Autres activités » : retiré s'il ne porte plus aucun chantier.
delete from public.suivi_activites a
  where a.id = 'autres' and not exists (select 1 from public.suivi_chantiers c where c.activite = a.id);

-- Achats : requêtes de test du 29/11 rattachées aux anciennes BU fictives.
delete from public.requests
  where business_unit_id in ('bu-apic', 'bu-trans', 'bu-com', 'bu-log', 'bu-sg')
    and created_at < '2026-11-30'
    and status = 'rejetee_ajournee';
-- Si plus aucune requête : la prochaine sera REQ-<année>-001.
select setval('public.request_reference_number', 1, false)
  where not exists (select 1 from public.requests);

alter table public.suivi_pesees enable trigger suivi_pesees_garde;
alter table public.suivi_blocages enable trigger suivi_blocages_garde;
alter table public.suivi_journal enable trigger suivi_journal_immuable;
alter table public.requests enable trigger requests_guard_procedure;

-- Contrôle : ce qui reste.
select 'secteurs' as quoi, string_agg(nom, ', ' order by ordre) as detail from public.suivi_activites
union all
select 'personnes', string_agg(p.nom, ', ' order by p.nom) from public.suivi_profils p
union all
select 'chantiers', count(*)::text from public.suivi_chantiers
union all
select 'sites', count(*)::text from public.suivi_sites
union all
select 'comptes fictifs restants', count(*)::text from auth.users
  where lower(email) like '%@demo.melifera.test' or lower(email) like '%@exemple.test'
union all
select 'requêtes d''achat', count(*)::text from public.requests;
