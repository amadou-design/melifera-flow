-- =====================================================================
-- DONNÉES DE TEST — stocks d'aliment et de viande.
-- À coller APRÈS la migration stocks et, pour l'aliment, après le test des
-- 100 bovins (les sorties d'aliment viennent de leurs distributions).
-- Tout est marqué TEST : note « [TEST] », fournisseurs et clients
-- « TEST … », bœufs abattus « TEST-A… ». À retirer avec
-- suivi_test_stocks_nettoyage.sql. Le script retire d'abord les anciennes
-- données TEST : on peut le relancer.
--
-- Aliment (Ferme Melifera), pour voir chaque cas :
--   * concentré : moins de 7 jours de stock (alerte rouge) ;
--   * foin : moins de 14 jours (alerte orange) ;
--   * maralfalfa, son, tourteau : stock suffisant ;
--   * graines de coton : reçues, pas encore distribuées ;
--   * lait des veaux : consommé mais sans stock suivi.
-- Viande : 4 bœufs abattus et découpés (un par semaine), volaille chaque
-- semaine, livraisons quotidiennes aux boucheries et ventes à la ferme.
-- Le filet est en rupture, la langue presque épuisée.
-- =====================================================================

-- 0. Anciennes données TEST.
alter table public.suivi_stock_aliment_mvts disable trigger suivi_stock_aliment_garde;
alter table public.suivi_viande_mvts disable trigger suivi_viande_mvts_garde;
delete from public.suivi_stock_aliment_mvts where note like '[TEST]%';
delete from public.suivi_viande_mvts where note like '[TEST]%';
alter table public.suivi_stock_aliment_mvts enable trigger suivi_stock_aliment_garde;
alter table public.suivi_viande_mvts enable trigger suivi_viande_mvts_garde;
delete from public.suivi_bovins b where b.boucle like 'TEST-A%'
  and not exists (select 1 from public.suivi_pesees p where p.bovin_id = b.id)
  and not exists (select 1 from public.suivi_rations r where r.bovin_id = b.id);

do $$
declare
  v_site uuid := (select id from public.suivi_sites where code = 'FERME');
  v_elev uuid := (select id from public.suivi_profils order by ('embouche' = any (activites)) desc, nom limit 1);
  v_valo uuid := (select id from public.suivi_profils order by ('valorisation' = any (activites)) desc, nom limit 1);
  v_logi uuid := (select id from public.suivi_profils
                  order by ('logistique' = any (activites)) desc, ('valorisation' = any (activites)) desc, nom limit 1);
  v_op uuid; v_bovin uuid; d int; k int; r record; v_kg numeric; v_client text; v_part numeric;
  clients text[] := array['TEST Boucherie Médina', 'TEST Boucherie Parcelles', 'TEST Clients ferme'];
begin
  if v_site is null then raise exception 'Site FERME absent : appliquez d''abord la migration élevage.'; end if;
  if v_elev is null then raise exception 'Aucun profil Suivi : connectez-vous une fois à l''application.'; end if;
  perform setseed(0.17);

  -- 1. Aliment : (jours avant aujourd'hui, type, aliment, kg, prix FCFA/kg, fournisseur)
  create temp table _a (j int, type text, aliment text, kg numeric, prix numeric, fourn text) on commit drop;
  insert into _a values
    (30, 'inventaire', 'concentre', 2000, null, ''),
    (30, 'inventaire', 'foin', 1500, null, ''),
    (20, 'inventaire', 'maralfalfa', 30000, null, ''),
    (25, 'entree', 'concentre', 4500, 260, 'TEST SEDIMA Thiès'),
    (12, 'entree', 'concentre', 3000, 265, 'TEST SEDIMA Thiès'),
    (20, 'entree', 'foin', 4000, 110, 'TEST GIE Niayes'),
    (15, 'entree', 'maralfalfa', 12000, 25, 'TEST Récolte parcelle Nord'),
    (10, 'entree', 'maralfalfa', 12000, 25, 'TEST Récolte parcelle Nord'),
    (5, 'entree', 'maralfalfa', 12000, 25, 'TEST Récolte parcelle Sud'),
    (2, 'entree', 'maralfalfa', 12000, 25, 'TEST Récolte parcelle Sud'),
    (28, 'entree', 'son', 6000, 150, 'TEST Moulin de Diourbel'),
    (40, 'entree', 'tourteau', 500, 300, 'TEST Huilerie Kaolack'),
    (3, 'entree', 'coton', 1000, 180, 'TEST SODEFITEX');
  for r in select * from _a order by j desc loop
    insert into public.suivi_stock_aliment_mvts (operation_id, site_id, aliment_id, type, quantite_kg, prix_kg,
      fournisseur, date_mvt, note, auteur_id, saisie_le)
    values (gen_random_uuid(), v_site, r.aliment, r.type, r.kg, r.prix, r.fourn, current_date - r.j,
      case when r.type = 'inventaire' then '[TEST] Inventaire du soir' else '[TEST] Réception' end,
      v_elev, now() - make_interval(days => r.j));
  end loop;

  -- 2. Viande : rendements de découpe d'un bœuf (kg) et part vendue par semaine.
  create temp table _m (morceau text, kg numeric, vendu numeric) on commit drop;
  insert into _m values
    ('filet', 6, 1.25), ('faux_filet', 12, 0.95), ('rumsteck', 10, 0.9), ('gite', 30, 0.9),
    ('epaule', 34, 0.85), ('cotes', 30, 0.9), ('collier', 18, 0.85), ('jarret', 15, 0.8),
    ('hachee', 25, 0.95), ('os', 20, 0.6),
    ('foie', 6, 0.95), ('coeur', 2, 0.8), ('langue', 2, 1.0), ('tripes', 12, 0.9),
    ('rognons', 1.2, 0.8), ('queue', 1.5, 0.85), ('pieds', 8, 0.7),
    ('poulet', 60, 0.9), ('cuisses', 15, 0.85), ('blancs', 12, 0.9);
  create temp table _stk (morceau text primary key, kg numeric) on commit drop;

  -- Inventaire de départ (J-28).
  v_op := gen_random_uuid();
  insert into _stk select morceau, round(kg * 0.4, 1) from _m;
  insert into public.suivi_viande_mvts (operation_id, morceau_id, type, motif, quantite_kg, date_mvt, note, auteur_id, saisie_le)
  select v_op, s.morceau, 'inventaire', 'inventaire', s.kg, current_date - 28, '[TEST] Inventaire chambre froide', v_valo,
         now() - interval '28 days'
  from _stk s;

  for d in reverse 27..1 loop
    -- Abattage et découpe un jour par semaine.
    if d in (27, 20, 13, 6) then
      k := (27 - d) / 7 + 1;
      insert into public.suivi_bovins (site_id, boucle, categorie, nom, race, sexe, poids_entree_kg, date_entree,
        statut, date_sortie, note)
      values (v_site, format('TEST-A%s', lpad(k::text, 3, '0')), 'boeuf', '', 'Gobra', 'M',
        round((400 + random() * 60)::numeric), current_date - d - 90, 'abattu', current_date - d, '[TEST] Abattu pour la découpe')
      returning id into v_bovin;
      v_op := gen_random_uuid();
      for r in select * from _m where morceau not in ('poulet', 'cuisses', 'blancs') loop
        v_kg := round(r.kg * (0.94 + random() * 0.12)::numeric, 1);
        insert into public.suivi_viande_mvts (operation_id, morceau_id, type, motif, quantite_kg, bovin_id, date_mvt, note,
          auteur_id, saisie_le)
        values (v_op, r.morceau, 'entree', 'decoupe', v_kg, v_bovin, current_date - d, '[TEST] Découpe', v_valo,
          now() - make_interval(days => d));
        update _stk set kg = kg + v_kg where morceau = r.morceau;
      end loop;
      v_op := gen_random_uuid();
      for r in select * from _m where morceau in ('poulet', 'cuisses', 'blancs') loop
        v_kg := round(r.kg * (0.9 + random() * 0.2)::numeric, 1);
        insert into public.suivi_viande_mvts (operation_id, morceau_id, type, motif, quantite_kg, date_mvt, note,
          auteur_id, saisie_le)
        values (v_op, r.morceau, 'entree', 'decoupe', v_kg, current_date - d, '[TEST] Volaille déplumée', v_valo,
          now() - make_interval(days => d));
        update _stk set kg = kg + v_kg where morceau = r.morceau;
      end loop;
    end if;

    -- Sorties du jour : boucheries (livraison) et clients de la ferme (vente).
    foreach v_client in array clients loop
      v_part := case v_client when 'TEST Boucherie Médina' then 0.45 when 'TEST Boucherie Parcelles' then 0.35 else 0.2 end;
      v_op := gen_random_uuid();
      for r in select m.*, s.kg stock from _m m join _stk s using (morceau) loop
        v_kg := least(r.stock, round(r.kg * r.vendu / 7 * v_part * (0.7 + random() * 0.6)::numeric, 1));
        if v_kg >= 0.1 then
          insert into public.suivi_viande_mvts (operation_id, morceau_id, type, motif, quantite_kg, client, date_mvt,
            note, auteur_id, saisie_le)
          values (v_op, r.morceau, 'sortie', case when v_client like 'TEST Boucherie%' then 'livraison' else 'vente' end,
            v_kg, v_client, current_date - d, '[TEST] Sortie du jour',
            case when v_client like 'TEST Boucherie%' then v_logi else v_valo end, now() - make_interval(days => d));
          update _stk set kg = kg - v_kg where morceau = r.morceau;
        end if;
      end loop;
    end loop;
  end loop;

  -- Une perte (rupture de froid) il y a 10 jours.
  insert into public.suivi_viande_mvts (operation_id, morceau_id, type, motif, quantite_kg, date_mvt, note, auteur_id)
  select gen_random_uuid(), 'hachee', 'sortie', 'perte', least(3, kg), current_date - 10,
         '[TEST] Perte : coupure de courant chambre froide', v_valo
  from _stk where morceau = 'hachee' and kg >= 3;
end $$;
