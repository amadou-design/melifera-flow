-- Données FICTIVES : complète la démonstration avec l'organisation par
-- activité et un compte Président de démonstration.
-- À exécuter après suivi_demo_seed.sql et la migration « organisation
-- réelle ». Réexécutable. Mot de passe : Pilote-2026!

create extension if not exists pgcrypto;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
values ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated',
  'president@demo.melifera.test', crypt('Pilote-2026!', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{"nom":"Présidence (démo)"}'::jsonb, now(), now(), '', '', '', '')
on conflict (id) do nothing;
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from auth.users u where u.id = 'a0000000-0000-4000-8000-000000000006'
on conflict (provider_id, provider) do nothing;

insert into public.suivi_profils (id, nom, fonction) values
  ('a0000000-0000-4000-8000-000000000006', 'Présidence (démo)', 'Président du groupe')
on conflict (id) do nothing;
insert into public.suivi_roles (user_id, role) values
  ('a0000000-0000-4000-8000-000000000006', 'president')
on conflict do nothing;

-- Activités des directeurs et des chantiers de démonstration.
update public.suivi_profils set activites = array['embouche'] where id in
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003');
update public.suivi_profils set activites = array['valorisation'] where id = 'a0000000-0000-4000-8000-000000000004';
update public.suivi_chantiers set activite = 'embouche' where id in
  ('c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000005')
  and activite is null;
update public.suivi_chantiers set activite = 'valorisation' where id in
  ('c0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000004')
  and activite is null;
