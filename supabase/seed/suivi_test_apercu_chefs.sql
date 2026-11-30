-- =====================================================================
-- TEST « aperçu des météos » : des chantiers fictifs pour chaque chef de
-- chantier, avec un mélange de météos (soleil, éclaircie, pluie, orage,
-- brume), pour voir le rendu côté Présidence et Direction générale.
--   * Tous les chantiers commencent par « TEST — » et ont pour objectif
--     « Chantier de test (aperçu des météos) ».
--   * Chaque chantier est confié au vrai profil du chef. Si un chef n'a
--     pas encore de profil, un profil « <Nom> (TEST) » est créé à sa place.
--   * Réexécutable sans doublon. Pour tout retirer :
--     suivi_test_apercu_chefs_nettoyage.sql
-- =====================================================================

-- Profil du chef (vrai si possible, sinon profil de test).
create or replace function pg_temp.test_chef(p_nom text, p_activite text) returns uuid
language plpgsql as $$
declare m uuid;
begin
  select id into m from public.suivi_profils
   where nom = p_nom or nom = p_nom || ' (TEST)' order by (nom = p_nom) desc, created_at limit 1;
  if m is null then
    m := md5('test-profil-' || p_nom)::uuid;
    begin
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
      values ('00000000-0000-0000-0000-000000000000', m, 'authenticated', 'authenticated',
        'test.' || md5(p_nom) || '@demo.melifera.test', '',
        '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nom', p_nom || ' (TEST)'), now(), now(), '', '', '', '')
      on conflict (id) do nothing;
      insert into public.suivi_profils (id, nom, fonction, activites)
      values (m, p_nom || ' (TEST)', 'Chef de chantier (profil de test)', array[p_activite])
      on conflict (id) do nothing;
    exception when others then
      raise notice 'Profil de test impossible pour % : %', p_nom, sqlerrm;
      return null;
    end;
  end if;
  insert into public.suivi_roles (user_id, role) values (m, 'directeur') on conflict do nothing;
  return m;
end $$;

-- Un chantier de test avec une grande tâche et la météo voulue.
create or replace function pg_temp.test_chantier(
  p_chef uuid, p_activite text, p_nom text, p_tache text, p_livrable text, p_meteo text, p_cause text default '')
returns void language plpgsql as $$
declare
  c uuid := md5('test-chantier-' || p_nom)::uuid;
  t uuid := md5('test-tache-' || p_nom)::uuid;
begin
  if p_chef is null then return; end if;
  if exists (select 1 from public.suivi_chantiers where id = c) then return; end if;
  insert into public.suivi_chantiers (id, nom, objectif, directeur_id, activite)
  values (c, 'TEST — ' || p_nom, 'Chantier de test (aperçu des météos)', p_chef, p_activite);
  insert into public.suivi_taches (id, chantier_id, ordre, nom, responsable, livrable, echeance, critique, validee, avancement)
  values (t, c, 1, p_tache, '', p_livrable,
          case p_meteo when 'pluie' then current_date - 3 else current_date + 10 end,
          p_meteo in ('pluie', 'orage'), false,
          case p_meteo when 'soleil' then 70 when 'eclaircie' then 45 when 'pluie' then 60 when 'orage' then 20 else 0 end);
  if p_meteo = 'brume' then return; end if; -- aucun point : « à renseigner »
  insert into public.suivi_points (chantier_id, tache_id, auteur_id, tenable, avance, bloque)
  values (c, t, p_chef,
          (case p_meteo when 'eclaircie' then 'orange' when 'orage' then 'rouge' else 'vert' end)::public.suivi_tenable,
          case when p_meteo in ('soleil', 'pluie') then 'Travaux en cours.' else '' end,
          case when p_meteo in ('eclaircie', 'orage') then p_cause else '' end);
  if p_meteo in ('eclaircie', 'orage') then
    insert into public.suivi_blocages (chantier_id, tache_id, cause, critique, decision_attendue, echeance_decision, signale_par)
    values (c, t, p_cause, p_meteo = 'orage', 'Décision de test : ' || lower(p_cause), current_date + 3, p_chef);
  end if;
end $$;

do $$
declare ch uuid;
begin
  ch := pg_temp.test_chef('Maodo Wandianga', 'embouche');
  perform pg_temp.test_chantier(ch, 'embouche', 'Pesée mensuelle du lot d''embouche', 'Pesée du lot', 'Pesées saisies', 'soleil');
  perform pg_temp.test_chantier(ch, 'embouche', 'Semis de maralfalfa', 'Semis', 'Parcelle semée', 'eclaircie', 'Semences livrées en retard');
  perform pg_temp.test_chantier(ch, 'embouche', 'Ration de finition', 'Livraison de la ration', 'Stock de 30 jours', 'pluie');
  perform pg_temp.test_chantier(ch, 'embouche', 'Forage des parcelles', 'Réparation du forage', 'Forage en service', 'orage', 'Pompe du forage en panne');
  perform pg_temp.test_chantier(ch, 'embouche', 'Clôture des parcelles', 'Pose de la clôture', 'Clôture posée', 'brume');

  ch := pg_temp.test_chef('Gora Faye', 'valorisation');
  perform pg_temp.test_chantier(ch, 'valorisation', 'Abattage hebdomadaire des bœufs', 'Abattage de la semaine', 'Carcasses pesées', 'soleil');
  perform pg_temp.test_chantier(ch, 'valorisation', 'Chambres froides de l''abattoir', 'Mise aux normes', 'Froid à 2 °C', 'orage', 'Acompte du frigoriste non versé');
  perform pg_temp.test_chantier(ch, 'valorisation', 'Vente de volaille plumée', 'Déplumage et vente', 'Lot vendu', 'eclaircie', 'Plumeuse en panne une journée sur deux');

  ch := pg_temp.test_chef('Boubacar Wandianga', 'genie_civil');
  perform pg_temp.test_chantier(ch, 'genie_civil', 'Sentier d''accès au site', 'Terrassement du sentier', 'Sentier praticable', 'pluie');
  perform pg_temp.test_chantier(ch, 'genie_civil', 'Hangar de stockage', 'Charpente du hangar', 'Hangar couvert', 'soleil');

  ch := pg_temp.test_chef('Bertrand Molière', 'genie_civil');
  perform pg_temp.test_chantier(ch, 'genie_civil', 'Réfection des bâtiments d''élevage', 'Toiture des étables', 'Toiture refaite', 'eclaircie', 'Tôles en rupture chez le fournisseur');
  perform pg_temp.test_chantier(ch, 'genie_civil', 'Clôture du périmètre', 'Pose des poteaux', 'Périmètre clos', 'soleil');

  ch := pg_temp.test_chef('Dado Wandianga', 'immobilier');
  perform pg_temp.test_chantier(ch, 'immobilier', 'Mise en location de la villa 1', 'Annonce Airbnb', 'Annonce en ligne', 'soleil');
  perform pg_temp.test_chantier(ch, 'immobilier', 'Photos des logements', 'Séance photo', 'Photos livrées', 'brume');

  ch := pg_temp.test_chef('Amoul Goudiaby', 'finance');
  perform pg_temp.test_chantier(ch, 'finance', 'Clôture comptable de novembre', 'Rapprochement bancaire', 'Comptes clos', 'pluie');
  perform pg_temp.test_chantier(ch, 'finance', 'Paiement des fournisseurs d''aliment', 'Règlement des factures', 'Factures payées', 'soleil');

  ch := pg_temp.test_chef('Souleymane Wandianga', 'logistique');
  perform pg_temp.test_chantier(ch, 'logistique', 'Tournée de livraison des boucheries', 'Livraison du samedi', 'Viandes livrées', 'orage', 'Camion frigorifique immobilisé');
  perform pg_temp.test_chantier(ch, 'logistique', 'Suivi des recettes par bœuf', 'Saisie des recettes', 'Tableau à jour', 'soleil');
end $$;
