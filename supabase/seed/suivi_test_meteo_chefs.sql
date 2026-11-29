-- =====================================================================
-- Données FICTIVES pour le test d'acceptation « Météo des chefs ».
-- Un chef de test reçoit quatre chantiers : deux verts, un orange et un
-- rouge critique. Score attendu : (100 + 100 + 50 + 0) / 4 = 62,5, Éclaircie.
-- Le chantier orange passe au vert quand le chef lève son blocage :
-- score 75, Soleil, l'alerte critique reste affichée.
--
-- Compte : chef.test.meteo@demo.melifera.test / Pilote-2026!
-- Réexécutable. Pour tout retirer : suivi_test_meteo_chefs_nettoyage.sql
-- =====================================================================

create extension if not exists pgcrypto;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
values ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-0000000000e0', 'authenticated', 'authenticated',
  'chef.test.meteo@demo.melifera.test', crypt('Pilote-2026!', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{"nom":"Chef Test Météo"}'::jsonb, now(), now(), '', '', '', '')
on conflict (id) do nothing;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from auth.users u where u.id = 'a0000000-0000-4000-8000-0000000000e0'
on conflict (provider_id, provider) do nothing;

insert into public.suivi_profils (id, nom, fonction) values
  ('a0000000-0000-4000-8000-0000000000e0', 'Chef Test Météo', 'Directeur de chantier (compte de test)')
on conflict (id) do nothing;
insert into public.suivi_roles (user_id, role) values
  ('a0000000-0000-4000-8000-0000000000e0', 'directeur')
on conflict do nothing;

insert into public.suivi_chantiers (id, nom, objectif, directeur_id) values
  ('c0000000-0000-4000-8000-0000000000e1', 'TEST météo — vert 1', 'Chantier de test', 'a0000000-0000-4000-8000-0000000000e0'),
  ('c0000000-0000-4000-8000-0000000000e2', 'TEST météo — vert 2', 'Chantier de test', 'a0000000-0000-4000-8000-0000000000e0'),
  ('c0000000-0000-4000-8000-0000000000e3', 'TEST météo — orange', 'Chantier de test', 'a0000000-0000-4000-8000-0000000000e0'),
  ('c0000000-0000-4000-8000-0000000000e4', 'TEST météo — rouge critique', 'Chantier de test', 'a0000000-0000-4000-8000-0000000000e0')
on conflict (id) do nothing;

insert into public.suivi_taches (id, chantier_id, ordre, nom, responsable, livrable, echeance, critique, validee, avancement) values
  ('f0000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-0000000000e1', 1, 'Tâche de test', 'Chef Test Météo', 'Livrable de test', current_date + 10, false, false, 20),
  ('f0000000-0000-4000-8000-0000000000e2', 'c0000000-0000-4000-8000-0000000000e2', 1, 'Tâche de test', 'Chef Test Météo', 'Livrable de test', current_date + 10, false, false, 20),
  ('f0000000-0000-4000-8000-0000000000e3', 'c0000000-0000-4000-8000-0000000000e3', 1, 'Approvisionnement en aliment', 'Chef Test Météo', 'Stock de 30 jours', current_date + 10, false, false, 40),
  ('f0000000-0000-4000-8000-0000000000e4', 'c0000000-0000-4000-8000-0000000000e4', 1, 'Installation du groupe froid', 'Chef Test Météo', 'Procès-verbal de réception', current_date + 12, true, false, 10)
on conflict (id) do nothing;

-- Points (insertion directe : le script tourne sans session)
insert into public.suivi_points (id, chantier_id, tache_id, auteur_id, tenable, avance, bloque)
select v.id::uuid, v.c::uuid, v.t::uuid, 'a0000000-0000-4000-8000-0000000000e0'::uuid, v.ten::public.suivi_tenable, v.av, v.bl
from (values
  ('90000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-0000000000e1', 'f0000000-0000-4000-8000-0000000000e1', 'vert', 'RAS.', ''),
  ('90000000-0000-4000-8000-0000000000e2', 'c0000000-0000-4000-8000-0000000000e2', 'f0000000-0000-4000-8000-0000000000e2', 'vert', 'RAS.', ''),
  ('90000000-0000-4000-8000-0000000000e3', 'c0000000-0000-4000-8000-0000000000e3', 'f0000000-0000-4000-8000-0000000000e3', 'orange', '', 'Livraison d''aliment incertaine'),
  ('90000000-0000-4000-8000-0000000000e4', 'c0000000-0000-4000-8000-0000000000e4', 'f0000000-0000-4000-8000-0000000000e4', 'rouge', '', 'Acompte du frigoriste non versé')
) v(id, c, t, ten, av, bl)
where not exists (select 1 from public.suivi_points p where p.id = v.id::uuid);

insert into public.suivi_blocages (id, chantier_id, tache_id, cause, critique, decision_attendue, echeance_decision, signale_par)
select v.id::uuid, v.c::uuid, v.t::uuid, v.cause, v.crit, v.dec, current_date + 3, 'a0000000-0000-4000-8000-0000000000e0'::uuid
from (values
  ('80000000-0000-4000-8000-0000000000e3', 'c0000000-0000-4000-8000-0000000000e3', 'f0000000-0000-4000-8000-0000000000e3',
   'Livraison d''aliment incertaine', false, 'Valider un fournisseur de secours'),
  ('80000000-0000-4000-8000-0000000000e4', 'c0000000-0000-4000-8000-0000000000e4', 'f0000000-0000-4000-8000-0000000000e4',
   'Acompte du frigoriste non versé', true, 'Valider le versement de l''acompte')
) v(id, c, t, cause, crit, dec)
where not exists (select 1 from public.suivi_blocages b where b.id = v.id::uuid);
