-- Read-only post-deployment checks; execute with the database read-query tool.
select 'Four production products with expected units and sources' as test,
  (select jsonb_object_agg(id, jsonb_build_array(unite, source)) from public.suivi_produits)
  = '{"mais":["t","saisie"],"ensilage":["t","saisie"],"boeufs":["têtes","registre"],"lait":["L","saisie"]}'::jsonb as passed
union all
select 'No TEST cattle remain', not exists(select 1 from public.suivi_bovins where boucle like 'TEST-%')
union all
select 'No explicitly TEST projects remain', not exists(select 1 from public.suivi_chantiers where nom like 'TEST —%' or nom like 'TEST météo —%' or objectif = 'Chantier de test (aperçu des météos)')
union all
select 'No TEST feed stock movements remain', not exists(select 1 from public.suivi_stock_aliment_mvts where note like '[TEST]%')
union all
select 'No TEST meat stock movements remain', not exists(select 1 from public.suivi_viande_mvts where note like '[TEST]%')
union all
select 'Production tables reject anonymous reads', bool_and(not has_table_privilege('anon', format('public.%I', t), 'SELECT')) from unnest(array['suivi_produits','suivi_objectifs','suivi_production']) t
union all
select 'Direct production writes are forbidden', bool_and(not has_table_privilege('authenticated',format('public.%I',t),'INSERT') and not has_table_privilege('authenticated',format('public.%I',t),'UPDATE') and not has_table_privilege('authenticated',format('public.%I',t),'DELETE')) from unnest(array['suivi_produits','suivi_objectifs','suivi_production']) t
union all
select 'All deletion guards are restored', not exists(select 1 from pg_trigger t join pg_class c on t.tgrelid=c.oid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal and t.tgenabled='D');