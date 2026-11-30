-- À exécuter après le chargement du fichier 4_test_100_bovins_a_coller.sql.
-- Lecture seule ; nécessite une connexion de test privilégiée.
do $$
begin
  if (select count(*) from public.suivi_bovins where boucle like 'TEST-%') <> 100 then
    raise exception 'Attendu : 100 animaux TEST';
  end if;
  if (select count(*) from public.suivi_bovins where boucle like 'TEST-%' and categorie = 'vache_laitiere') <> 30 then
    raise exception 'Attendu : 30 vaches laitières TEST';
  end if;
  if (select count(*) from public.suivi_bovins where boucle like 'TEST-%' and categorie = 'boeuf') <> 50 then
    raise exception 'Attendu : 50 bœufs TEST';
  end if;
  if (select count(*) from public.suivi_bovins where boucle like 'TEST-%' and categorie = 'veau') <> 20 then
    raise exception 'Attendu : 20 veaux TEST';
  end if;
  if exists (
    select 1 from public.suivi_bovins b
    cross join lateral public.suivi_conso_bovin(b.id, current_date - 57, current_date) fast
    cross join lateral (
      select sum(c.kg) kg, count(distinct c.jour)::integer jours
      from public.suivi_conso_jours(current_date - 57, current_date) c
      where c.bovin_id = b.id
    ) previous
    where b.boucle like 'TEST-%'
      and (fast.kg is distinct from previous.kg or fast.jours is distinct from previous.jours)
  ) then
    raise exception 'Les calculs accélérés doivent conserver la consommation et les jours nourris';
  end if;
end $$;