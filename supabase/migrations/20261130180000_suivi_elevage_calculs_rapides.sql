-- Élevage : calculs plus rapides pour un grand troupeau (100 animaux et plus).
-- La consommation d'un animal est lue directement par l'index des
-- distributions qui le concernent, au lieu de dérouler toutes les
-- distributions de la période pour chaque animal. Résultats identiques.
-- Réexécutable.

create or replace function public.suivi_conso_bovin(p_bovin uuid, p_du date, p_au date)
returns table (kg numeric, jours integer)
language sql stable security definer set search_path = public as $$
  select sum(r.quantite_kg / cardinality(r.repartie_sur)), count(distinct r.date_ration)::int
  from suivi_rations r
  where r.repartie_sur @> array[p_bovin] and r.annulee_le is null
    and r.date_ration between p_du and p_au
$$;
revoke all on function public.suivi_conso_bovin(uuid, date, date) from public, anon, authenticated;

create or replace function public.suivi_indicateurs_bovin(p_bovin uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  l record; prev record; f record;
  v_conso numeric; v_conso7 numeric; v_jours7 int;
  v_gmq_recent numeric; v_gmq_periode numeric; v_ic numeric;
begin
  select * into l from suivi_points_poids(p_bovin) order by jour desc limit 1;
  select * into prev from suivi_points_poids(p_bovin) where jour < l.jour order by jour desc limit 1;
  select * into f from suivi_points_poids(p_bovin) where jour >= l.jour - 90 and jour < l.jour order by jour asc limit 1;
  if prev.jour is not null then
    v_gmq_recent := round((l.poids - prev.poids) / (l.jour - prev.jour) * 1000);
  end if;
  if f.jour is not null then
    v_gmq_periode := round((l.poids - f.poids) / (l.jour - f.jour) * 1000);
    select c.kg into v_conso from suivi_conso_bovin(p_bovin, f.jour, l.jour - 1) c;
    if l.poids > f.poids and coalesce(v_conso, 0) > 0 then
      v_ic := round(v_conso / (l.poids - f.poids), 1);
    end if;
  end if;
  select c.kg, c.jours into v_conso7, v_jours7 from suivi_conso_bovin(p_bovin, current_date - 6, current_date) c;
  return jsonb_build_object(
    'dernier_poids', l.poids, 'derniere_pesee', l.jour, 'source', l.source,
    'precedent_poids', prev.poids, 'precedente_pesee', prev.jour,
    'gmq_recent', v_gmq_recent, 'gmq_periode', v_gmq_periode, 'periode_du', f.jour,
    'conso_periode', round(v_conso, 1), 'ic', v_ic,
    'conso_jour_7j', case when v_jours7 > 0 then round(v_conso7 / 7, 1) end,
    'jours_nourris_7j', coalesce(v_jours7, 0));
end $$;

-- Synthèse élevage : par catégorie, par animal, courbes (poids hebdomadaire interpolé entre pesées).
create or replace function public.suivi_elevage_synthese(p_jours integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_jours int := greatest(least(coalesce(p_jours, 30), 180), 7);
  v_du date := current_date - v_jours + 1;
  v_animaux jsonb;
  v_nourris uuid[];
begin
  if not suivi_voit_elevage() then
    raise exception 'Réservé à la Direction générale, au Président et au responsable de l''élevage.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'boucle', b.boucle, 'nom', b.nom, 'categorie', b.categorie,
           'enclos', l.code, 'site', s.nom, 'conso_periode', round(coalesce(cp.kg, 0), 1),
           'indicateurs', suivi_indicateurs_bovin(b.id)) order by b.categorie, b.boucle), '[]'::jsonb)
    into v_animaux
    from suivi_bovins b join suivi_sites s on s.id = b.site_id left join suivi_lots l on l.id = b.lot_id
    left join lateral suivi_conso_bovin(b.id, v_du, current_date) cp on true
    where b.statut = 'present';
  select coalesce(array_agg(distinct c.bovin_id), '{}') into v_nourris
    from suivi_conso_jours(current_date - 1, current_date - 1) c;

  return jsonb_build_object(
    'du', v_du, 'au', current_date, 'jours', v_jours,
    'animaux', v_animaux,
    'categories', coalesce((select jsonb_agg(t.obj order by array_position(array['vache_laitiere', 'boeuf', 'veau'], t.categorie))
      from (select k.categorie, jsonb_build_object(
        'categorie', k.categorie,
        'effectif', count(*),
        'conso_periode', round(sum((a->>'conso_periode')::numeric), 1),
        'conso_tete_jour', round(sum((a->>'conso_periode')::numeric) / count(*) / v_jours, 1),
        'poids_moyen', round(avg((a->'indicateurs'->>'dernier_poids')::numeric)),
        'gmq_moyen', round(avg((a->'indicateurs'->>'gmq_periode')::numeric)),
        'ic_moyen', round(avg((a->'indicateurs'->>'ic')::numeric), 1),
        'sans_pesee_30j', count(*) filter (where (a->'indicateurs'->>'derniere_pesee') is null
                                             or (a->'indicateurs'->>'derniere_pesee')::date < current_date - 30),
        'en_perte', count(*) filter (where (a->'indicateurs'->>'gmq_recent')::numeric < 0),
        'non_nourris_hier', count(*) filter (where not (a->>'id')::uuid = any (v_nourris))) obj
      from jsonb_array_elements(v_animaux) a cross join lateral (select a->>'categorie' as categorie) k
      group by k.categorie) t), '[]'::jsonb),
    -- Consommation totale par jour et par catégorie (kg).
    'conso', coalesce((select jsonb_agg(jsonb_build_object('jour', d.jour,
          'vache_laitiere', round(coalesce(t.vl, 0), 1), 'boeuf', round(coalesce(t.bo, 0), 1), 'veau', round(coalesce(t.ve, 0), 1),
          'total', round(coalesce(t.vl, 0) + coalesce(t.bo, 0) + coalesce(t.ve, 0), 1)) order by d.jour)
        from generate_series(v_du, current_date, interval '1 day') as d(jour)
        left join lateral (
          select sum(c.kg) filter (where b.categorie = 'vache_laitiere') vl,
                 sum(c.kg) filter (where b.categorie = 'boeuf') bo,
                 sum(c.kg) filter (where b.categorie = 'veau') ve
          from suivi_conso_jours(d.jour::date, d.jour::date) c join suivi_bovins b on b.id = c.bovin_id) t on true), '[]'::jsonb),
    -- Poids moyen par catégorie, chaque semaine (dernier poids connu de chaque animal présent).
    'croissance', coalesce((select jsonb_agg(jsonb_build_object('jour', t.jour, 'vache_laitiere', t.vl, 'boeuf', t.bo, 'veau', t.ve)
          order by t.jour)
        from (select w.jour,
                round(avg(pp.poids) filter (where b.categorie = 'vache_laitiere'), 1) vl,
                round(avg(pp.poids) filter (where b.categorie = 'boeuf'), 1) bo,
                round(avg(pp.poids) filter (where b.categorie = 'veau'), 1) ve
              from (select (current_date - 7 * g)::date jour from generate_series(0, greatest(v_jours / 7, 8)) g) w
              cross join suivi_bovins b
              -- Poids estimé ce jour-là : interpolé entre la pesée d'avant et celle d'après.
              cross join lateral (
                select case when n.jour is null then a.poids
                            else a.poids + (n.poids - a.poids) * (w.jour - a.jour) / (n.jour - a.jour) end as poids
                from (select p.jour, p.poids from suivi_points_poids(b.id) p where p.jour <= w.jour order by p.jour desc limit 1) a
                left join lateral (select p.jour, p.poids from suivi_points_poids(b.id) p where p.jour > w.jour order by p.jour limit 1) n on true
              ) pp
              where b.statut = 'present' or b.date_sortie > w.jour
              group by w.jour) t), '[]'::jsonb),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom, 'kg', round(t.kg, 1)) order by t.kg desc)
        from (select c.aliment_id, sum(c.kg) kg from suivi_conso_jours(v_du, current_date) c group by 1) t
        join suivi_aliments a on a.id = t.aliment_id), '[]'::jsonb),
    'saisies', jsonb_build_object(
        'aujourdhui', (select count(*) from suivi_rations where date_ration = current_date and annulee_le is null),
        'derniere', (select max(recue_le) from suivi_rations where annulee_le is null))
  );
end $$;

