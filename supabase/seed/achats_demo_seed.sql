-- Données fictives de démonstration pour les requêtes d'achat.
-- Réutilise les comptes de démonstration du Suivi Projets (même mot de passe)
-- et leur donne un profil Achats dans le monde « démo », séparé des vraies
-- requêtes et de la vraie Politique d'achat. À appliquer après
-- suivi_demo_seed.sql. Rejouable sans doublon.

insert into public.achats_utilisateurs (id, nom, roles, fonction, user_id, demo, ordre) values
  ('demo-dg', 'Direction générale', array['admin', 'validateur'], 'Administration et validation (démo)',
   'a0000000-0000-4000-8000-000000000005', true, 101),
  ('demo-moussa', 'Moussa Sarr', array['admin', 'validateur'], 'Second administrateur (démo)',
   'a0000000-0000-4000-8000-000000000004', true, 102),
  ('demo-ibrahima', 'Ibrahima Faye', array['validateur'], 'Responsable administratif et financier (démo)',
   'a0000000-0000-4000-8000-000000000003', true, 103),
  ('demo-ousmane', 'Ousmane Ba', array['demandeur'], 'Responsable de BU (démo)',
   'a0000000-0000-4000-8000-000000000001', true, 104),
  ('demo-fatou', 'Fatou Diallo', array['demandeur'], 'Responsable de BU (démo)',
   'a0000000-0000-4000-8000-000000000002', true, 105)
on conflict (id) do update set nom = excluded.nom, roles = excluded.roles, fonction = excluded.fonction,
  user_id = excluded.user_id, demo = true, ordre = excluded.ordre;

-- Politique d'achat de démonstration : copie de la vraie politique (si elle
-- existe), avec des autorités et des BU fictives.
insert into public.app_settings (key, value)
select 'melifera-demo',
       coalesce((select value from public.app_settings where key = 'melifera'), '{}'::jsonb)
       || jsonb_build_object(
            'authorityUsers', jsonb_build_object(
              'BU', '[]'::jsonb, 'RAF', jsonb_build_array('demo-ibrahima'),
              'DG', jsonb_build_array('demo-dg'), 'PRESIDENT', jsonb_build_array('demo-moussa')),
            'userBusinessUnits', jsonb_build_object('demo-ousmane', 'bu-embouche', 'demo-fatou', 'bu-valorisation'))
on conflict (key) do nothing;
