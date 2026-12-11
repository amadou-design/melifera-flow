-- =====================================================================
-- Élevage : journal de la tablette et vaches laitières sans pesée
--  * Journal du jour (suivi_elevage_journal) : chaque distribution d'aliment
--    et chaque pesée saisies par la tablette, avec les totaux par catégorie
--    (kg mangés et kg par tête). Visible par la DG, le Président et le
--    responsable de l'élevage (Maodo, appelé « Kao »).
--  * Les vaches laitières sont nourries mais jamais pesées : la base refuse
--    une nouvelle pesée de vache laitière et la synthèse ne calcule plus de
--    poids, de gain ni d'alerte « sans pesée » pour elles.
-- Réexécutable : uniquement des « create or replace ».
-- =====================================================================

-- 1. Pesée : refusée pour les vaches laitières ----------------------------
create or replace function public.suivi_enregistrer_pesee(
  p_id uuid, p_site uuid, p_boucle text, p_poids numeric, p_date date, p_saisie_le timestamptz default null)
returns jsonb language plpgsql volatile security invoker set search_path = public as $$
declare v_bovin uuid; v_categorie text; v_boucle text := upper(btrim(coalesce(p_boucle, ''))); v_inserted uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if not suivi_saisit_elevage(p_site) then
    raise exception 'Vous n''êtes pas chef de ce site.' using errcode = '42501';
  end if;
  if exists (select 1 from suivi_pesees where id = p_id) then
    return jsonb_build_object('statut', 'deja_recue', 'id', p_id);
  end if;
  if v_boucle = '' then raise exception 'Indiquez le numéro de boucle.'; end if;
  select id, categorie into v_bovin, v_categorie from suivi_bovins where site_id = p_site and boucle = v_boucle;
  if v_bovin is null then
    raise exception 'Aucun bovin % sur ce site. Vérifiez le numéro.', v_boucle;
  end if;
  if v_categorie = 'vache_laitiere' then
    raise exception '% est une vache laitière : les vaches laitières ne sont pas pesées.', v_boucle;
  end if;
  if p_poids is null or p_poids < 30 or p_poids > 1000 then
    raise exception 'Un bovin pèse entre 30 et 1 000 kg. Vérifiez la saisie.';
  end if;
  insert into suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id, saisie_le)
  values (p_id, v_bovin, p_site, p_poids, p_date, auth.uid(), coalesce(p_saisie_le, now()))
  on conflict (id) do nothing
  returning id into v_inserted;
  return jsonb_build_object('statut', case when v_inserted is null then 'deja_recue' else 'enregistree' end, 'id', p_id, 'boucle', v_boucle);
end $$;

-- 2. Synthèse : pas de poids ni de courbe de croissance pour les laitières --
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
        'pesee', k.categorie <> 'vache_laitiere',
        'poids_moyen', case when k.categorie <> 'vache_laitiere' then round(avg((a->'indicateurs'->>'dernier_poids')::numeric)) end,
        'gmq_moyen', case when k.categorie <> 'vache_laitiere' then round(avg((a->'indicateurs'->>'gmq_periode')::numeric)) end,
        'ic_moyen', case when k.categorie <> 'vache_laitiere' then round(avg((a->'indicateurs'->>'ic')::numeric), 1) end,
        'sans_pesee_30j', count(*) filter (where k.categorie <> 'vache_laitiere' and ((a->'indicateurs'->>'derniere_pesee') is null
                                             or (a->'indicateurs'->>'derniere_pesee')::date < current_date - 30)),
        'en_perte', count(*) filter (where k.categorie <> 'vache_laitiere' and (a->'indicateurs'->>'gmq_recent')::numeric < 0),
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
    'croissance', coalesce((select jsonb_agg(jsonb_build_object('jour', t.jour, 'boeuf', t.bo, 'veau', t.ve)
          order by t.jour)
        from (select w.jour,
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
              where b.categorie <> 'vache_laitiere' and (b.statut = 'present' or b.date_sortie > w.jour)
              group by w.jour) t), '[]'::jsonb),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom, 'kg', round(t.kg, 1)) order by t.kg desc)
        from (select c.aliment_id, sum(c.kg) kg from suivi_conso_jours(v_du, current_date) c group by 1) t
        join suivi_aliments a on a.id = t.aliment_id), '[]'::jsonb),
    'saisies', jsonb_build_object(
        'aujourdhui', (select count(*) from suivi_rations where date_ration = current_date and annulee_le is null),
        'derniere', (select max(recue_le) from suivi_rations where annulee_le is null))
  );
end $$;


-- 3. Journal de la tablette pour un jour ------------------------------------
create or replace function public.suivi_elevage_journal(p_jour date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_jour date := coalesce(p_jour, current_date);
begin
  if not suivi_voit_elevage() then
    raise exception 'Réservé à la Direction générale, au Président et au responsable de l''élevage.' using errcode = '42501';
  end if;
  if v_jour > current_date or v_jour < current_date - 400 then
    raise exception 'Choisissez un jour des 13 derniers mois.';
  end if;
  return jsonb_build_object(
    'jour', v_jour,
    -- Ce que chaque catégorie a mangé ce jour-là (parts d'enclos comprises).
    'totaux', coalesce((select jsonb_agg(t.obj order by array_position(array['boeuf', 'veau', 'vache_laitiere'], t.categorie))
      from (select b.categorie, jsonb_build_object(
              'categorie', b.categorie,
              'kg', round(sum(c.kg), 1),
              'tetes', count(distinct c.bovin_id),
              'kg_tete', round(sum(c.kg) / nullif(count(distinct c.bovin_id), 0), 1)) obj
            from suivi_conso_jours(v_jour, v_jour) c join suivi_bovins b on b.id = c.bovin_id
            group by b.categorie) t), '[]'::jsonb),
    -- Animaux présents ce jour-là sans aucun aliment saisi.
    'non_nourris', coalesce((select jsonb_agg(jsonb_build_object('categorie', x.categorie, 'n', x.n))
      from (select b.categorie, count(*) n from suivi_bovins b
            where (b.date_entree is null or b.date_entree <= v_jour)
              and (b.statut = 'present' or b.date_sortie > v_jour)
              and not exists (select 1 from suivi_rations r
                              where r.date_ration = v_jour and r.annulee_le is null and r.repartie_sur @> array[b.id])
            group by b.categorie) x), '[]'::jsonb),
    'rations', coalesce((select jsonb_agg(jsonb_build_object(
          'id', r.id, 'moment', r.moment, 'site', s.nom,
          'cible', case when r.lot_id is not null then 'Enclos ' || l.code else b.boucle end,
          'categories', (select coalesce(jsonb_agg(distinct x.categorie), '[]'::jsonb)
                         from suivi_bovins x where x.id = any (r.repartie_sur)),
          'tetes', cardinality(r.repartie_sur),
          'aliment', a.nom, 'kg', r.quantite_kg,
          'kg_tete', round(r.quantite_kg / cardinality(r.repartie_sur), 1),
          'donne_par', r.donne_par, 'auteur', p.nom, 'saisie_le', r.saisie_le,
          'annulee', r.annulee_le is not null)
        order by array_position(array['matin', 'midi', 'soir', ''], r.moment), r.saisie_le)
      from suivi_rations r
      join suivi_aliments a on a.id = r.aliment_id
      join suivi_sites s on s.id = r.site_id
      join suivi_profils p on p.id = r.auteur_id
      left join suivi_lots l on l.id = r.lot_id
      left join suivi_bovins b on b.id = r.bovin_id
      where r.date_ration = v_jour), '[]'::jsonb),
    'pesees', coalesce((select jsonb_agg(jsonb_build_object(
          'id', pe.id, 'bovin_id', b.id, 'boucle', b.boucle, 'nom', b.nom, 'categorie', b.categorie,
          'poids', pe.poids_kg, 'precedent', pr.poids, 'precedent_le', pr.jour,
          'gmq', case when pr.jour is not null then round((pe.poids_kg - pr.poids) / (v_jour - pr.jour) * 1000) end,
          'auteur', p.nom, 'saisie_le', pe.saisie_le)
        order by b.categorie, b.boucle)
      from suivi_pesees pe
      join suivi_bovins b on b.id = pe.bovin_id
      join suivi_profils p on p.id = pe.auteur_id
      left join lateral (select pp.jour, pp.poids from suivi_points_poids(b.id) pp
                         where pp.jour < v_jour order by pp.jour desc limit 1) pr on true
      where pe.date_pesee = v_jour), '[]'::jsonb)
  );
end $$;

revoke all on function public.suivi_elevage_journal(date) from public, anon;
grant execute on function public.suivi_elevage_journal(date) to authenticated;
