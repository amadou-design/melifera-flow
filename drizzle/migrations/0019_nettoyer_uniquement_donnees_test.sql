lock table public.suivi_bovins, public.suivi_lots, public.suivi_rations, public.suivi_pesees, public.suivi_ouvriers, public.suivi_stock_aliment_mvts, public.suivi_viande_mvts, public.suivi_chantiers, public.suivi_taches, public.suivi_points, public.suivi_blocages, public.suivi_journal, public.suivi_chantier_sites in share row exclusive mode;
create temp table nettoyage_bovins on commit drop as select id from public.suivi_bovins where boucle like 'TEST-%';
create temp table nettoyage_chantiers on commit drop as select id from public.suivi_chantiers where nom like 'TEST —%' or nom like 'TEST météo —%' or objectif = 'Chantier de test (aperçu des météos)';
create temp table nettoyage_conservation on commit drop as
select 'comptes' as genre, count(*)::text as empreinte from auth.users
union all select 'profils', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_profils t
union all select 'sites', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_sites t
union all select 'chantiers', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_chantiers t where id not in (select id from nettoyage_chantiers)
union all select 'bovins', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_bovins t where id not in (select id from nettoyage_bovins)
union all select 'resultats', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by activite,mois),'')) from public.suivi_resultats_mensuels t
union all select 'objectifs', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_objectifs t
union all select 'production', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_production t
union all select 'stocks_aliment', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_stock_aliment_mvts t where note not like '[TEST]%'
union all select 'stocks_viande', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_viande_mvts t where note not like '[TEST]%';
do $$ begin
 if exists(select 1 from public.suivi_viande_mvts where bovin_id in (select id from nettoyage_bovins) and note not like '[TEST]%') then raise exception 'Un bovin TEST porte un mouvement réel : nettoyage arrêté.'; end if;
 if exists(select 1 from public.suivi_rations r where (r.bovin_id in (select id from nettoyage_bovins) or r.repartie_sur && array(select id from nettoyage_bovins)) and exists(select 1 from unnest(r.repartie_sur) b(id) where b.id not in (select id from nettoyage_bovins))) then raise exception 'Une distribution mélange animaux TEST et réels : nettoyage arrêté.'; end if;
end $$;
alter table public.suivi_stock_aliment_mvts disable trigger suivi_stock_aliment_garde;
alter table public.suivi_viande_mvts disable trigger suivi_viande_mvts_garde;
alter table public.suivi_rations disable trigger suivi_rations_garde;
alter table public.suivi_pesees disable trigger suivi_pesees_garde;
alter table public.suivi_blocages disable trigger suivi_blocages_garde;
alter table public.suivi_journal disable trigger suivi_journal_immuable;
delete from public.suivi_stock_aliment_mvts where note like '[TEST]%';
delete from public.suivi_viande_mvts where note like '[TEST]%';
delete from public.suivi_rations where bovin_id in (select id from nettoyage_bovins) or repartie_sur && array(select id from nettoyage_bovins) or lot_id in (select id from public.suivi_lots where code like 'TEST-%' and not exists(select 1 from public.suivi_bovins b where b.lot_id = suivi_lots.id and b.id not in (select id from nettoyage_bovins)));
delete from public.suivi_pesees where bovin_id in (select id from nettoyage_bovins);
delete from public.suivi_bovins where id in (select id from nettoyage_bovins);
delete from public.suivi_lots l where code like 'TEST-%' and not exists(select 1 from public.suivi_bovins b where b.lot_id = l.id);
delete from public.suivi_ouvriers where nom like 'TEST %';
delete from public.suivi_blocages where chantier_id in (select id from nettoyage_chantiers);
delete from public.suivi_points where chantier_id in (select id from nettoyage_chantiers);
delete from public.suivi_journal where chantier_id in (select id from nettoyage_chantiers);
delete from public.suivi_taches where chantier_id in (select id from nettoyage_chantiers);
delete from public.suivi_chantier_sites where chantier_id in (select id from nettoyage_chantiers);
delete from public.suivi_chantiers where id in (select id from nettoyage_chantiers);
alter table public.suivi_stock_aliment_mvts enable trigger suivi_stock_aliment_garde;
alter table public.suivi_viande_mvts enable trigger suivi_viande_mvts_garde;
alter table public.suivi_rations enable trigger suivi_rations_garde;
alter table public.suivi_pesees enable trigger suivi_pesees_garde;
alter table public.suivi_blocages enable trigger suivi_blocages_garde;
alter table public.suivi_journal enable trigger suivi_journal_immuable;
do $$ declare apres jsonb; avant jsonb; begin
select jsonb_object_agg(genre,empreinte) into avant from nettoyage_conservation;
select jsonb_object_agg(genre,empreinte) into apres from (
select 'comptes' as genre, count(*)::text as empreinte from auth.users
union all select 'profils', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_profils t
union all select 'sites', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_sites t
union all select 'chantiers', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_chantiers t where id not in (select id from nettoyage_chantiers)
union all select 'bovins', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_bovins t where id not in (select id from nettoyage_bovins)
union all select 'resultats', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by activite,mois),'')) from public.suivi_resultats_mensuels t
union all select 'objectifs', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_objectifs t
union all select 'production', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_production t
union all select 'stocks_aliment', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_stock_aliment_mvts t where note not like '[TEST]%'
union all select 'stocks_viande', md5(coalesce(string_agg(row_to_json(t)::text,'|' order by id),'')) from public.suivi_viande_mvts t where note not like '[TEST]%'
) v;
if avant is distinct from apres then raise exception 'Les données réelles ont changé : nettoyage annulé.'; end if;
if exists(select 1 from public.suivi_bovins where boucle like 'TEST-%') or exists(select 1 from public.suivi_chantiers where id in(select id from nettoyage_chantiers)) or exists(select 1 from public.suivi_stock_aliment_mvts where note like '[TEST]%') or exists(select 1 from public.suivi_viande_mvts where note like '[TEST]%') then raise exception 'Des données TEST restent : nettoyage annulé.'; end if;
end $$;