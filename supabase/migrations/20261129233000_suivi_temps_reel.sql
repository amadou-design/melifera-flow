-- Météo des chefs de chantier : diffusion en temps réel des changements qui
-- modifient une fiche, la barre d'un chef ou la météo globale.
-- Additif et réexécutable. Supabase Realtime applique la RLS existante :
-- chacun ne reçoit que les changements des chantiers qu'il peut lire.
do $$
declare t text;
begin
  foreach t in array array['suivi_points', 'suivi_blocages', 'suivi_taches', 'suivi_chantiers'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
