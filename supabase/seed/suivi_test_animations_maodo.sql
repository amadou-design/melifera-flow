-- =====================================================================
-- TEST « animations météo » : 5 chantiers fictifs confiés à Maodo
-- Wandianga (activité Embouche et agriculture), un par météo :
--   soleil (dans les délais), éclaircie (à risque), pluie (en retard),
--   orage (bloqué), brume (à renseigner).
-- Tous les noms commencent par « TEST animation ». Réexécutable.
-- Si Maodo n'a pas encore de profil (jamais connecté), un profil fictif
-- « Maodo Wandianga (TEST) » est créé à la place.
-- Pour tout retirer : suivi_test_animations_maodo_nettoyage.sql
-- =====================================================================
do $$
declare
  m uuid;
  c1 uuid := 'c7000000-0000-4000-8000-000000000001';
  c2 uuid := 'c7000000-0000-4000-8000-000000000002';
  c3 uuid := 'c7000000-0000-4000-8000-000000000003';
  c4 uuid := 'c7000000-0000-4000-8000-000000000004';
  c5 uuid := 'c7000000-0000-4000-8000-000000000005';
begin
  select p.id into m from public.suivi_profils p
   where p.nom ilike 'Maodo Wandianga%' order by p.created_at limit 1;

  if m is null then
    m := 'a7000000-0000-4000-8000-000000000001';
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', m, 'authenticated', 'authenticated',
      'maodo.test.animation@demo.melifera.test', '', null,
      '{"provider":"email","providers":["email"]}'::jsonb, '{"nom":"Maodo Wandianga (TEST)"}'::jsonb, now(), now(), '', '', '', '')
    on conflict (id) do nothing;
    insert into public.suivi_profils (id, nom, fonction)
    values (m, 'Maodo Wandianga (TEST)', 'Responsable embouche et agriculture (profil de test)')
    on conflict (id) do nothing;
  end if;
  insert into public.suivi_roles (user_id, role) values (m, 'directeur') on conflict do nothing;

  insert into public.suivi_chantiers (id, nom, objectif, directeur_id, activite) values
    (c1, 'TEST animation — soleil', 'Test des animations météo', m, 'embouche'),
    (c2, 'TEST animation — éclaircie', 'Test des animations météo', m, 'embouche'),
    (c3, 'TEST animation — pluie (en retard)', 'Test des animations météo', m, 'embouche'),
    (c4, 'TEST animation — orage (bloqué)', 'Test des animations météo', m, 'embouche'),
    (c5, 'TEST animation — brume (à renseigner)', 'Test des animations météo', m, 'embouche')
  on conflict (id) do nothing;

  insert into public.suivi_taches (id, chantier_id, ordre, nom, responsable, livrable, echeance, critique, validee, avancement) values
    ('f7000000-0000-4000-8000-000000000001', c1, 1, 'Pesée mensuelle du lot', 'Maodo Wandianga', 'Pesées saisies', current_date + 10, false, false, 60),
    ('f7000000-0000-4000-8000-000000000002', c2, 1, 'Semis de maralfalfa', 'Maodo Wandianga', 'Parcelle semée', current_date + 8, false, false, 40),
    ('f7000000-0000-4000-8000-000000000003', c3, 1, 'Livraison de la ration', 'Maodo Wandianga', 'Stock de 30 jours', current_date - 3, true, false, 70),
    ('f7000000-0000-4000-8000-000000000004', c4, 1, 'Réparation du forage', 'Maodo Wandianga', 'Forage en service', current_date + 5, true, false, 20),
    ('f7000000-0000-4000-8000-000000000005', c5, 1, 'Clôture des parcelles', 'Maodo Wandianga', 'Clôture posée', current_date + 15, false, false, 0)
  on conflict (id) do nothing;

  -- Points (le chantier « brume » n'en a volontairement aucun).
  insert into public.suivi_points (id, chantier_id, tache_id, auteur_id, tenable, avance, bloque)
  select v.id::uuid, v.c, v.t::uuid, m, v.ten::public.suivi_tenable, v.av, v.bl
  from (values
    ('97000000-0000-4000-8000-000000000001', c1, 'f7000000-0000-4000-8000-000000000001', 'vert', 'Pesées en cours, rien à signaler.', ''),
    ('97000000-0000-4000-8000-000000000002', c2, 'f7000000-0000-4000-8000-000000000002', 'orange', '', 'Semences livrées en retard'),
    ('97000000-0000-4000-8000-000000000003', c3, 'f7000000-0000-4000-8000-000000000003', 'vert', 'Ration commandée.', ''),
    ('97000000-0000-4000-8000-000000000004', c4, 'f7000000-0000-4000-8000-000000000004', 'rouge', '', 'Pompe du forage en panne')
  ) v(id, c, t, ten, av, bl)
  where not exists (select 1 from public.suivi_points p where p.id = v.id::uuid);

  insert into public.suivi_blocages (id, chantier_id, tache_id, cause, critique, decision_attendue, echeance_decision, signale_par)
  select v.id::uuid, v.c, v.t::uuid, v.cause, v.crit, v.dec, current_date + 3, m
  from (values
    ('87000000-0000-4000-8000-000000000002', c2, 'f7000000-0000-4000-8000-000000000002',
     'Semences livrées en retard', false, 'Valider un autre fournisseur de semences'),
    ('87000000-0000-4000-8000-000000000004', c4, 'f7000000-0000-4000-8000-000000000004',
     'Pompe du forage en panne', true, 'Valider l''achat d''une pompe neuve')
  ) v(id, c, t, cause, crit, dec)
  where not exists (select 1 from public.suivi_blocages b where b.id = v.id::uuid);
end $$;
