-- =====================================================================
-- DONNÉES DE TEST — élevage (à coller APRÈS la migration élevage).
-- Tout est marqué TEST : boucles « TEST-… », enclos « TEST-… »,
-- ouvriers « TEST … ». À retirer avec suivi_test_elevage_nettoyage.sql.
--
-- 13 animaux sur 8 semaines : 6 bœufs d'embouche, 4 vaches laitières,
-- 3 veaux, une distribution matin et soir par enclos, des pesées toutes les
-- deux semaines. Un bœuf (TEST-B06) perd du poids : il doit ressortir en alerte.
-- Réexécutable : un second passage ne double rien.
-- =====================================================================

do $$
declare
  v_site uuid := (select id from public.suivi_sites where code = 'FERME');
  v_auteur uuid := (select id from public.suivi_profils
                    order by ('embouche' = any (activites)) desc, nom limit 1);
  v_e1 uuid; v_l1 uuid; v_v1 uuid;
  b record; d int; v_lot uuid; v_animaux uuid[];
begin
  if v_site is null then raise exception 'Site FERME absent : appliquez d''abord la migration élevage.'; end if;
  if v_auteur is null then raise exception 'Aucun profil Suivi : connectez-vous une fois à l''application.'; end if;
  if exists (select 1 from public.suivi_bovins where boucle like 'TEST-%') then
    raise notice 'Données de test déjà présentes : rien à faire.';
    return;
  end if;

  insert into public.suivi_lots (site_id, code, libelle) values (v_site, 'TEST-E1', 'TEST Enclos embouche') returning id into v_e1;
  insert into public.suivi_lots (site_id, code, libelle) values (v_site, 'TEST-L1', 'TEST Enclos laitières') returning id into v_l1;
  insert into public.suivi_lots (site_id, code, libelle) values (v_site, 'TEST-V1', 'TEST Enclos veaux') returning id into v_v1;

  insert into public.suivi_ouvriers (site_id, nom) values (v_site, 'TEST Ibou'), (v_site, 'TEST Mamadou')
    on conflict do nothing;

  -- boucle, catégorie, enclos, poids d'entrée, GMQ (g/j) sur la période, GMQ des 2 dernières semaines
  insert into public.suivi_bovins (site_id, lot_id, boucle, nom, categorie, race, sexe, poids_entree_kg, date_entree)
  select v_site, case x.cat when 'boeuf' then v_e1 when 'vache_laitiere' then v_l1 else v_v1 end,
         x.boucle, x.nom, x.cat, x.race, x.sexe, x.poids, current_date - 56
  from (values
    ('TEST-B01', '', 'boeuf', 'Gobra', 'M', 312), ('TEST-B02', '', 'boeuf', 'Gobra', 'M', 298),
    ('TEST-B03', '', 'boeuf', 'Djakoré', 'M', 335), ('TEST-B04', '', 'boeuf', 'Gobra', 'M', 287),
    ('TEST-B05', '', 'boeuf', 'Métisse', 'M', 351), ('TEST-B06', '', 'boeuf', 'Gobra', 'M', 305),
    ('TEST-VL01', 'Diarra', 'vache_laitiere', 'Holstein x Gobra', 'F', 410), ('TEST-VL02', 'Ndèye', 'vache_laitiere', 'Montbéliarde x Gobra', 'F', 395),
    ('TEST-VL03', 'Fatim', 'vache_laitiere', 'Holstein x Gobra', 'F', 428), ('TEST-VL04', 'Awa', 'vache_laitiere', 'Gobra', 'F', 372),
    ('TEST-VE01', '', 'veau', 'Holstein x Gobra', 'F', 74), ('TEST-VE02', '', 'veau', 'Gobra', 'M', 81),
    ('TEST-VE03', '', 'veau', 'Montbéliarde x Gobra', 'M', 69)
  ) as x(boucle, nom, cat, race, sexe, poids);

  -- Pesées à J-42, J-28, J-14 et J-3 (croissance régulière, sauf TEST-B06 qui chute en fin de période).
  for b in
    select bv.id, bv.boucle, bv.poids_entree_kg p0, g.gmq, g.gmq_fin
    from public.suivi_bovins bv join (values
      ('TEST-B01', 1150, 1200), ('TEST-B02', 980, 900), ('TEST-B03', 1250, 1300), ('TEST-B04', 820, 700),
      ('TEST-B05', 1080, 1150), ('TEST-B06', 900, -350),
      ('TEST-VL01', 120, 90), ('TEST-VL02', 80, 60), ('TEST-VL03', 150, 110), ('TEST-VL04', 60, 40),
      ('TEST-VE01', 650, 700), ('TEST-VE02', 720, 780), ('TEST-VE03', 560, 600)
    ) as g(boucle, gmq, gmq_fin) on g.boucle = bv.boucle
  loop
    insert into public.suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id, saisie_le)
    select gen_random_uuid(), b.id, v_site,
           round((b.p0 + b.gmq * least(56 - j, 42) / 1000.0
                  + case when j < 14 then b.gmq_fin * (14 - j) / 1000.0 else 0 end
                  + (random() - 0.5) * 3)::numeric, 1),
           current_date - j, v_auteur, now()
    from unnest(array[42, 28, 14, 3]) as j;
  end loop;

  -- Distributions par enclos, matin et soir, sur 56 jours (quantités par tête avec un peu de variation).
  for d in 0..55 loop
    foreach v_lot in array array[v_e1, v_l1, v_v1] loop
      select array_agg(id order by boucle) into v_animaux from public.suivi_bovins where lot_id = v_lot;
      insert into public.suivi_rations (id, site_id, lot_id, aliment_id, quantite_kg, date_ration, moment, donne_par,
                                        repartie_sur, auteur_id, saisie_le)
      select gen_random_uuid(), v_site, v_lot, r.aliment,
             round((r.kg_tete * cardinality(v_animaux) * (0.9 + random() * 0.2) * (1 + (55 - d) / 400.0))::numeric, 1),
             current_date - d, r.moment, case when d % 2 = 0 then 'TEST Ibou' else 'TEST Mamadou' end,
             v_animaux, v_auteur, now()
      from (values
        (v_e1, 'maralfalfa', 'matin', 12.0), (v_e1, 'concentre', 'matin', 2.0),
        (v_e1, 'maralfalfa', 'soir', 10.0), (v_e1, 'concentre', 'soir', 2.0), (v_e1, 'foin', 'soir', 2.0),
        (v_l1, 'maralfalfa', 'matin', 15.0), (v_l1, 'son', 'matin', 1.5),
        (v_l1, 'maralfalfa', 'soir', 13.0), (v_l1, 'son', 'soir', 1.5),
        (v_v1, 'lait', 'matin', 2.0), (v_v1, 'lait', 'soir', 2.0), (v_v1, 'concentre', 'soir', 0.6)
      ) as r(lot, aliment, moment, kg_tete)
      where r.lot = v_lot;
    end loop;
  end loop;

  -- Complément individuel de tourteau pour TEST-B03, un jour sur deux.
  insert into public.suivi_rations (id, site_id, bovin_id, aliment_id, quantite_kg, date_ration, moment, donne_par,
                                    repartie_sur, auteur_id, saisie_le)
  select gen_random_uuid(), v_site, bv.id, 'tourteau', 1.5, current_date - d2, 'midi', 'TEST Ibou', array[bv.id], v_auteur, now()
  from public.suivi_bovins bv cross join generate_series(0, 55, 2) as d2
  where bv.boucle = 'TEST-B03';
end $$;
