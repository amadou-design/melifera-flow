-- Retire uniquement les données TEST de la production par site (note « [TEST] »).
-- Sites, superficies, cultures et objectifs réels sont conservés.
delete from public.suivi_production where note like '[TEST]%';
delete from public.suivi_objectifs where note = '[TEST]';
select 'objectifs TEST restants' as controle, count(*) from public.suivi_objectifs where note = '[TEST]'
union all
select 'saisies TEST restantes', count(*) from public.suivi_production where note like '[TEST]%';
