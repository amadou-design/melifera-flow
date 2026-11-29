-- =====================================================================
-- Données FICTIVES de la version de test « Suivi Projets ».
-- À exécuter UNE fois sur la base de test (éditeur SQL Lovable Cloud /
-- Supabase). Ne pas exécuter sur une base contenant de vraies personnes
-- portant ces adresses. Réexécutable : rien n'est dupliqué.
--
-- Mot de passe commun des comptes de test : Pilote-2026!
-- (à changer avant toute ouverture au-delà de l'équipe de test)
-- =====================================================================

create extension if not exists pgcrypto;

-- Comptes ------------------------------------------------------------
with comptes(id, email, nom) as (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'ousmane.ba@demo.melifera.test', 'Ousmane Ba'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, 'fatou.diallo@demo.melifera.test', 'Fatou Diallo'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, 'ibrahima.faye@demo.melifera.test', 'Ibrahima Faye'),
  ('a0000000-0000-4000-8000-000000000004'::uuid, 'moussa.sarr@demo.melifera.test', 'Moussa Sarr'),
  ('a0000000-0000-4000-8000-000000000005'::uuid, 'dg@demo.melifera.test', 'Direction générale')
)
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
  crypt('Pilote-2026!', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nom', nom), now(), now(), '', '', '', ''
from comptes
on conflict (id) do nothing;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from auth.users u where u.email like '%@demo.melifera.test'
on conflict (provider_id, provider) do nothing;

insert into public.suivi_profils (id, nom, fonction) values
  ('a0000000-0000-4000-8000-000000000001', 'Ousmane Ba', 'Chef de site Jolofira et directeur de chantier'),
  ('a0000000-0000-4000-8000-000000000002', 'Fatou Diallo', 'Cheffe de site Ngazobil'),
  ('a0000000-0000-4000-8000-000000000003', 'Ibrahima Faye', 'Directeur de chantier'),
  ('a0000000-0000-4000-8000-000000000004', 'Moussa Sarr', 'Directeur de chantier'),
  ('a0000000-0000-4000-8000-000000000005', 'Direction générale', 'Direction générale')
on conflict (id) do nothing;

insert into public.suivi_roles (user_id, role) values
  ('a0000000-0000-4000-8000-000000000001', 'chef_site'),
  ('a0000000-0000-4000-8000-000000000001', 'directeur'),
  ('a0000000-0000-4000-8000-000000000002', 'chef_site'),
  ('a0000000-0000-4000-8000-000000000003', 'directeur'),
  ('a0000000-0000-4000-8000-000000000004', 'directeur'),
  ('a0000000-0000-4000-8000-000000000005', 'dg')
on conflict do nothing;

-- Sites --------------------------------------------------------------
insert into public.suivi_sites (id, code, nom, activite) values
  ('b0000000-0000-4000-8000-000000000001', 'JOL', 'Jolofira', 'Embouche bovine'),
  ('b0000000-0000-4000-8000-000000000002', 'NGZ', 'Ngazobil', 'Embouche bovine et ensilage'),
  ('b0000000-0000-4000-8000-000000000003', 'SAN', 'Sandiara', 'Abattoir, stock froid et ventes')
on conflict (id) do nothing;

insert into public.suivi_affectations (user_id, site_id) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001'),
  ('a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002')
on conflict do nothing;

-- Chantiers ----------------------------------------------------------
insert into public.suivi_chantiers (id, nom, objectif, directeur_id) values
  ('c0000000-0000-4000-8000-000000000001', 'Engraissement des veaux, lot V1',
   'Engraisser les 7 veaux du lot V1 pendant 8 mois avec une pesée par mois', 'a0000000-0000-4000-8000-000000000003'),
  ('c0000000-0000-4000-8000-000000000002', 'Engraissement des bœufs, lot B2',
   'Finir les 5 bœufs du lot B2 pour l''abattoir de Sandiara', 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000003', 'Mise aux normes des chambres froides de l''abattoir',
   'Disposer de chambres froides conformes pour le frais, le congelé et le surgelé', 'a0000000-0000-4000-8000-000000000004'),
  ('c0000000-0000-4000-8000-000000000004', 'Ouverture de la boucherie Mellifera',
   'Ouvrir la première boucherie Mellifera au public', 'a0000000-0000-4000-8000-000000000004'),
  ('c0000000-0000-4000-8000-000000000005', 'Engraissement, lot N1 de Ngazobil',
   'Engraisser le lot N1 de Ngazobil', 'a0000000-0000-4000-8000-000000000003')
on conflict (id) do nothing;

insert into public.suivi_chantier_sites (chantier_id, site_id) values
  ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000003'),
  ('c0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000003'),
  ('c0000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000002')
on conflict do nothing;

-- Lots et bovins -----------------------------------------------------
insert into public.suivi_lots (id, site_id, chantier_id, code, libelle) values
  ('d0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'V1', 'Veaux, lot V1'),
  ('d0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'B2', 'Bœufs, lot B2'),
  ('d0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000005', 'N1', 'Bœufs, lot N1')
on conflict (id) do nothing;

insert into public.suivi_bovins (site_id, lot_id, boucle, categorie, poids_entree_kg, date_entree)
select 'b0000000-0000-4000-8000-000000000001'::uuid, 'd0000000-0000-4000-8000-000000000001'::uuid, b, 'veau', p, current_date - 62
from (values ('BV-018',176),('BV-019',182),('BV-020',169),('BV-021',190),('BV-022',174),('BV-023',181),('BV-024',236)) v(b,p)
on conflict (site_id, boucle) do nothing;

insert into public.suivi_bovins (site_id, lot_id, boucle, categorie, poids_entree_kg, date_entree)
select 'b0000000-0000-4000-8000-000000000001'::uuid, 'd0000000-0000-4000-8000-000000000002'::uuid, b, 'boeuf', p, current_date - 40
from (values ('BV-025',388),('BV-026',402),('BV-027',371),('BV-028',415),('BV-029',396)) v(b,p)
on conflict (site_id, boucle) do nothing;

insert into public.suivi_bovins (site_id, lot_id, boucle, categorie, poids_entree_kg, date_entree)
select 'b0000000-0000-4000-8000-000000000002'::uuid, 'd0000000-0000-4000-8000-000000000003'::uuid, b, 'boeuf', p, current_date - 30
from (values ('NG-101',350),('NG-102',362),('NG-103',341)) v(b,p)
on conflict (site_id, boucle) do nothing;

-- Quelques pesées antérieures (fictives)
insert into public.suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id, saisie_le)
select x.id::uuid, b.id, b.site_id, x.poids, current_date - x.j, x.auteur::uuid, now() - make_interval(days => x.j)
from (values
  ('e0000000-0000-4000-8000-000000000001', 'BV-024', 298, 12, 'a0000000-0000-4000-8000-000000000001'),
  ('e0000000-0000-4000-8000-000000000002', 'BV-021', 241, 12, 'a0000000-0000-4000-8000-000000000001'),
  ('e0000000-0000-4000-8000-000000000003', 'BV-022', 211, 1, 'a0000000-0000-4000-8000-000000000001'),
  ('e0000000-0000-4000-8000-000000000004', 'NG-101', 371, 3, 'a0000000-0000-4000-8000-000000000002')
) x(id, boucle, poids, j, auteur)
join public.suivi_bovins b on b.boucle = x.boucle
on conflict (id) do nothing;

-- Grandes tâches -----------------------------------------------------
insert into public.suivi_taches (id, chantier_id, ordre, nom, responsable, livrable, echeance, critique, validee, avancement) values
  ('f0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 1, 'Achat et bouclage des veaux', 'Ousmane Ba', 'Boucles saisies pour tout le lot', current_date - 62, true, true, 100),
  ('f0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 2, 'Pesée mensuelle de décembre', 'Ousmane Ba', 'Pesées des 7 veaux saisies', current_date + 4, false, false, 30),
  ('f0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 3, 'Bilan du gain de poids', 'Amadou', 'Courbe de gain par veau', current_date + 30, false, false, 0),
  ('f0000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000002', 1, 'Ration de finition', 'Ousmane Ba', 'Ration validée par le vétérinaire', current_date + 10, false, false, 50),
  ('f0000000-0000-4000-8000-000000000021', 'c0000000-0000-4000-8000-000000000003', 1, 'Diagnostic des installations', 'Mariama Sow', 'Rapport de diagnostic', current_date - 20, false, true, 100),
  ('f0000000-0000-4000-8000-000000000022', 'c0000000-0000-4000-8000-000000000003', 2, 'Choix du frigoriste', 'Moussa Sarr', 'Devis signé', current_date + 3, false, false, 60),
  ('f0000000-0000-4000-8000-000000000023', 'c0000000-0000-4000-8000-000000000003', 3, 'Travaux de mise aux normes', 'Moussa Sarr', 'Procès-verbal de réception', current_date + 16, true, false, 0),
  ('f0000000-0000-4000-8000-000000000031', 'c0000000-0000-4000-8000-000000000004', 1, 'Travaux d''aménagement', 'Cheikh Gueye', 'Procès-verbal de fin de travaux', current_date - 8, false, true, 100),
  ('f0000000-0000-4000-8000-000000000032', 'c0000000-0000-4000-8000-000000000004', 2, 'Livraison de la chambre froide', 'Moussa Sarr', 'Chambre froide à 2 °C pendant 48 h', current_date + 6, true, false, 40),
  ('f0000000-0000-4000-8000-000000000041', 'c0000000-0000-4000-8000-000000000005', 1, 'Pesée d''entrée du lot N1', 'Fatou Diallo', 'Pesées des 3 bœufs saisies', current_date + 5, false, false, 30)
on conflict (id) do nothing;

-- Derniers points d'avancement (insertion directe : le seed tourne sans session)
insert into public.suivi_points (id, chantier_id, auteur_id, tenable, avance, bloque) values
  ('90000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'vert', 'Rations normales, aucun animal malade.', ''),
  ('90000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'vert', 'Ration de finition en essai.', ''),
  ('90000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000004', 'vert', 'Deux devis reçus.', ''),
  ('90000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000004', 'vert', 'Travaux terminés et peinture faite.', '')
on conflict (id) do nothing;
