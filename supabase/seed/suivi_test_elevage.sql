-- =====================================================================
-- DONNÉES DE TEST — élevage : 100 animaux sur 8 semaines.
-- À coller APRÈS la migration élevage. Tout est marqué TEST : boucles
-- « TEST-… », enclos « TEST-… », ouvriers « TEST … ».
-- À retirer avec suivi_test_elevage_nettoyage.sql.
--
-- Troupeau : 30 vaches laitières (enclos TEST-L1, TEST-L2), 50 bœufs
-- d'embouche (TEST-E1 à TEST-E4, le lot E4 plus jeune et plus léger) et
-- 20 veaux (TEST-V1, TEST-V2). Aliment donné matin et soir par enclos,
-- pesées toutes les deux semaines. Pour voir les alertes :
--   * 4 bœufs perdent du poids à la dernière pesée, 3 vaches aussi ;
--   * 4 bœufs n'ont pas été pesés depuis plus de 30 jours ;
--   * l'enclos TEST-E3 n'a reçu aucun aliment hier.
-- Le script retire d'abord les anciennes données TEST : on peut le relancer.
-- =====================================================================

-- 0. Anciennes données TEST (même logique que le script de suppression).
alter table public.suivi_pesees disable trigger suivi_pesees_garde;
alter table public.suivi_rations disable trigger suivi_rations_garde;
delete from public.suivi_rations
  where lot_id in (select id from public.suivi_lots where code like 'TEST-%')
     or repartie_sur && array(select id from public.suivi_bovins where boucle like 'TEST-%');
delete from public.suivi_pesees where bovin_id in (select id from public.suivi_bovins where boucle like 'TEST-%');
delete from public.suivi_bovins where boucle like 'TEST-%';
delete from public.suivi_lots l where l.code like 'TEST-%'
  and not exists (select 1 from public.suivi_bovins b where b.lot_id = l.id);
delete from public.suivi_ouvriers where nom like 'TEST %';
alter table public.suivi_pesees enable trigger suivi_pesees_garde;
alter table public.suivi_rations enable trigger suivi_rations_garde;

do $$
declare
  v_site uuid := (select id from public.suivi_sites where code = 'FERME');
  v_auteur uuid := (select id from public.suivi_profils
                    order by ('embouche' = any (activites)) desc, nom limit 1);
  v_lot record; b record; d int; v_animaux uuid[]; v_crois numeric;
  noms text[] := array['Diarra','Ndèye','Fatim','Awa','Coumba','Khady','Rokhaya','Aminata','Mariama','Bineta',
                       'Adja','Dior','Seynabou','Yacine','Nogaye','Penda','Astou','Sokhna','Marème','Oumy',
                       'Fama','Ramatoulaye','Daba','Absa','Ngoné','Thioro','Codou','Maty','Khoudia','Soda'];
begin
  if v_site is null then raise exception 'Site FERME absent : appliquez d''abord la migration élevage.'; end if;
  if v_auteur is null then raise exception 'Aucun profil Suivi : connectez-vous une fois à l''application.'; end if;
  perform setseed(0.42);

  -- Enclos
  insert into public.suivi_lots (site_id, code, libelle) values
    (v_site, 'TEST-L1', 'TEST Laitières 1'), (v_site, 'TEST-L2', 'TEST Laitières 2'),
    (v_site, 'TEST-E1', 'TEST Embouche lot 1'), (v_site, 'TEST-E2', 'TEST Embouche lot 2'),
    (v_site, 'TEST-E3', 'TEST Embouche lot 3'), (v_site, 'TEST-E4', 'TEST Embouche lot 4 (jeunes)'),
    (v_site, 'TEST-V1', 'TEST Veaux 1'), (v_site, 'TEST-V2', 'TEST Veaux 2');

  insert into public.suivi_ouvriers (site_id, nom) values
    (v_site, 'TEST Ibou'), (v_site, 'TEST Mamadou'), (v_site, 'TEST Ousseynou'), (v_site, 'TEST Pape')
    on conflict do nothing;

  -- Animaux : (boucle, nom, catégorie, enclos, race, sexe, poids d'entrée, jours depuis l'entrée)
  create temp table _t (boucle text, nom text, cat text, enclos text, race text, sexe text,
                        p0 numeric, entree int, gmq numeric, gmq_fin numeric, peser_fin boolean) on commit drop;
  insert into _t
  select format('TEST-VL%s', lpad(i::text, 3, '0')), noms[i], 'vache_laitiere', case when i <= 15 then 'TEST-L1' else 'TEST-L2' end,
         (array['Holstein x Gobra','Montbéliarde x Gobra','Gobra','Jersiaise x Gobra'])[1 + i % 4], 'F',
         round(350 + random() * 100), 58, round(100 + random() * 120), null, true
  from generate_series(1, 30) i;
  insert into _t
  select format('TEST-B%s', lpad(i::text, 3, '0')), '', 'boeuf', format('TEST-E%s', least(4, 1 + (i - 1) / 13)),
         (array['Gobra','Djakoré','Métisse Gobra x Guzérat','Gobra'])[1 + i % 4], 'M',
         case when i > 39 then round(225 + random() * 55) else round(255 + random() * 85) end,
         58,
         round(750 + random() * 550), null, true
  from generate_series(1, 50) i;
  insert into _t
  select format('TEST-VE%s', lpad(i::text, 3, '0')), '', 'veau', case when i <= 10 then 'TEST-V1' else 'TEST-V2' end,
         (array['Holstein x Gobra','Gobra','Montbéliarde x Gobra'])[1 + i % 3], case when i % 2 = 0 then 'M' else 'F' end,
         round(55 + random() * 35), 58, round(550 + random() * 300), null, true
  from generate_series(1, 20) i;

  -- Alertes : pertes de poids récentes, animaux non pesés depuis plus de 30 jours.
  update _t set gmq_fin = -250 - round(random() * 200) where boucle in ('TEST-B007', 'TEST-B019', 'TEST-B031', 'TEST-B044');
  update _t set gmq_fin = -60 - round(random() * 80) where boucle in ('TEST-VL004', 'TEST-VL017', 'TEST-VL026');
  update _t set gmq_fin = 80 where boucle in ('TEST-VE006', 'TEST-VE014');
  update _t set peser_fin = false where boucle in ('TEST-B003', 'TEST-B015', 'TEST-B022', 'TEST-B036');

  insert into public.suivi_bovins (site_id, lot_id, boucle, nom, categorie, race, sexe, poids_entree_kg, date_entree)
  select v_site, l.id, t.boucle, t.nom, t.cat, t.race, t.sexe, t.p0, current_date - t.entree
  from _t t join public.suivi_lots l on l.site_id = v_site and l.code = t.enclos;

  -- Pesées toutes les deux semaines (J-55, J-41, J-27, J-13).
  insert into public.suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id, saisie_le)
  select gen_random_uuid(), bv.id, v_site,
         round((t.p0 + t.gmq * (t.entree - j) / 1000.0
                + case when j = 13 and t.gmq_fin is not null then (t.gmq_fin - t.gmq) * 14 / 1000.0 else 0 end
                + (random() - 0.5) * 2)::numeric, 1),
         current_date - j, v_auteur, now()
  from _t t join public.suivi_bovins bv on bv.boucle = t.boucle
  cross join unnest(array[55, 41, 27, 13]) as j
  where j < t.entree and (j > 27 or t.peser_fin)
    and bv.categorie <> 'vache_laitiere'; -- les vaches laitières ne sont pas pesées

  -- Aliment : matin et soir par enclos, quantités par tête qui suivent la croissance.
  for v_lot in select l.id, l.code from public.suivi_lots l where l.site_id = v_site and l.code like 'TEST-%' loop
    for d in 0..57 loop
      select array_agg(bv.id order by bv.boucle) into v_animaux
        from public.suivi_bovins bv where bv.lot_id = v_lot.id and bv.date_entree <= current_date - d;
      continue when v_animaux is null;
      continue when v_lot.code = 'TEST-E3' and d = 1;  -- oubli de saisie hier
      v_crois := 1 + (57 - d) / 300.0;
      insert into public.suivi_rations (id, site_id, lot_id, aliment_id, quantite_kg, date_ration, moment, donne_par,
                                        repartie_sur, auteur_id, saisie_le)
      select gen_random_uuid(), v_site, v_lot.id, r.aliment,
             round((r.kg_tete * cardinality(v_animaux) * (0.92 + random() * 0.16) * v_crois)::numeric, 1),
             current_date - d, r.moment,
             (array['TEST Ibou', 'TEST Mamadou', 'TEST Ousseynou', 'TEST Pape'])[1 + (d + length(v_lot.code)) % 4],
             v_animaux, v_auteur, now()
      from (values
        ('L', 'maralfalfa', 'matin', 15.0), ('L', 'son', 'matin', 1.5),
        ('L', 'maralfalfa', 'soir', 13.0), ('L', 'son', 'soir', 1.5), ('L', 'concentre', 'soir', 1.0),
        ('E', 'maralfalfa', 'matin', 11.0), ('E', 'concentre', 'matin', 2.0),
        ('E', 'maralfalfa', 'soir', 9.0), ('E', 'concentre', 'soir', 2.0), ('E', 'foin', 'soir', 2.0),
        ('V', 'lait', 'matin', greatest(0.8, 2.4 - (57 - d) * 0.02)), ('V', 'lait', 'soir', greatest(0.8, 2.4 - (57 - d) * 0.02)),
        ('V', 'concentre', 'soir', 0.4 + (57 - d) * 0.015), ('V', 'foin', 'matin', (57 - d) * 0.02)
      ) as r(groupe, aliment, moment, kg_tete)
      where r.groupe = substr(v_lot.code, 6, 1) and r.kg_tete > 0.05;
    end loop;
  end loop;

  -- Complément de tourteau pour 5 bœufs de TEST-E1, un jour sur deux.
  insert into public.suivi_rations (id, site_id, bovin_id, aliment_id, quantite_kg, date_ration, moment, donne_par,
                                    repartie_sur, auteur_id, saisie_le)
  select gen_random_uuid(), v_site, bv.id, 'tourteau', 1.5, current_date - d2, 'midi', 'TEST Ibou', array[bv.id], v_auteur, now()
  from public.suivi_bovins bv cross join generate_series(0, 56, 2) as d2
  where bv.boucle in ('TEST-B001', 'TEST-B002', 'TEST-B003', 'TEST-B004', 'TEST-B005');
end $$;

select categorie, count(*) as animaux from public.suivi_bovins where boucle like 'TEST-%' group by 1 order by 1;
