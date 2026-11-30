-- Requêtes d'achat : vraie connexion par compte et droits appliqués en base.
--
-- Avant : on choisissait un profil dans une liste, sans mot de passe, et
-- n'importe qui (même non connecté) pouvait lire et modifier les requêtes et
-- la Politique d'achat. Après :
--   * chaque personne se connecte avec son compte (les mêmes comptes que le
--     Suivi Projets) ; son profil Achats (identifiant historique « u-… »,
--     rôles cumulables) est lu dans l'annuaire achats_utilisateurs ;
--   * un demandeur ne voit que ses requêtes et celles qui lui sont confiées ;
--     les validateurs et l'Administration voient toutes les requêtes soumises ;
--   * seule l'Administration (Isseu Cissé et Omar Cissé) modifie la Politique
--     d'achat ;
--   * les comptes de démonstration vivent dans un monde séparé (requêtes et
--     Politique d'achat « melifera-demo ») et ne voient jamais les vraies
--     données.
-- Les requêtes existantes et la Politique d'achat sont conservées telles
-- quelles : les identifiants « u-… » restent la référence métier.
-- Aucune adresse e-mail n'est inscrite ici : elles sont renseignées à part,
-- hors du dépôt. Réexécutable.

-- 1. Annuaire Achats -------------------------------------------------------
create table if not exists public.achats_utilisateurs (
  id text primary key,
  nom text not null,
  roles text[] not null default '{}'
    check (roles <@ array['admin', 'demandeur', 'validateur']::text[]),
  fonction text not null default '',
  -- Adresse du compte à rattacher à la première connexion (jamais exposée).
  email text,
  user_id uuid unique references auth.users(id) on delete set null,
  demo boolean not null default false,
  ordre integer not null default 100,
  cree_le timestamptz not null default now()
);
create unique index if not exists achats_utilisateurs_email_idx
  on public.achats_utilisateurs (lower(email)) where email is not null;

-- Personnes réelles de MELIFERA (mêmes identifiants que l'application).
insert into public.achats_utilisateurs (id, nom, roles, fonction, ordre) values
  ('u-isseu', 'Isseu Cissé', array['admin', 'validateur'], 'CEO — Direction générale', 1),
  ('u-omar', 'Omar Cissé', array['admin', 'validateur'], 'Président', 2),
  ('u-gora', 'Gora Faye', array['demandeur'], 'Responsable valorisation', 3),
  ('u-maodo', 'Maodo Wandianga', array['demandeur'], 'Responsable embouche et agriculture', 4),
  ('u-boubacar', 'Boubacar Wandianga', array['demandeur'], 'Génie civil et sentiers', 5),
  ('u-bertrand', 'Bertrand Molière', array['demandeur'], 'Génie civil et sentiers', 6),
  ('u-dado', 'Dado Wandianga', array['demandeur'], 'Commercialisation immobilière', 7),
  ('u-amoul', 'Amoul Goudiaby', array['demandeur'], 'Finance et trésorerie', 8),
  ('u-souleymane', 'Souleymane Wandianga', array['demandeur'], 'Responsable logistique', 9)
on conflict (id) do update set nom = excluded.nom, roles = excluded.roles,
  fonction = excluded.fonction, ordre = excluded.ordre;

-- 2. Fonctions d'aide (security definer : lisent l'annuaire sans RLS) ------
create or replace function public.achats_mon_id()
returns text language sql stable security definer set search_path = public as $$
  select id from achats_utilisateurs where user_id = auth.uid()
$$;

create or replace function public.achats_a_role(p_role text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from achats_utilisateurs where user_id = auth.uid() and p_role = any (roles))
$$;

create or replace function public.achats_suis_demo()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select demo from achats_utilisateurs where user_id = auth.uid()), false)
$$;

create or replace function public.achats_est_demo(p_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select demo from achats_utilisateurs where id = p_id), false)
$$;

-- Clé de la Politique d'achat du monde de la personne connectée.
create or replace function public.achats_cle_reglages()
returns text language sql stable security definer set search_path = public as $$
  select case when public.achats_suis_demo() then 'melifera-demo' else 'melifera' end
$$;

-- Qui peut voir une requête (même règle que l'écran, appliquée en base).
create or replace function public.achats_voit_requete(
  p_requester text, p_owner text, p_status text, p_deleted timestamptz, p_data jsonb)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  me text := public.achats_mon_id();
  autorites jsonb;
begin
  if me is null then return false; end if;
  -- Monde réel et monde de démonstration ne se voient jamais.
  if public.achats_est_demo(p_requester) <> public.achats_suis_demo() then return false; end if;
  if public.achats_a_role('admin') then return true; end if;
  if p_requester = me then return true; end if;
  -- Brouillons et corbeille : demandeur et Administration uniquement.
  if p_deleted is not null or p_status = 'brouillon' then return false; end if;
  -- Les validateurs voient toutes les requêtes soumises.
  if public.achats_a_role('validateur') then return true; end if;
  if p_owner = me then return true; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_data -> 'approvals', '[]'::jsonb)) a
             where a ->> 'userId' = me) then return true; end if;
  if public.achats_a_role('validateur') and exists (
       select 1 from jsonb_array_elements(coalesce(p_data -> 'opinions', '[]'::jsonb)) o
       where o ->> 'value' = 'en_attente') then return true; end if;
  select value -> 'authorityUsers' into autorites from app_settings where key = public.achats_cle_reglages();
  if autorites is not null and exists (
       select 1 from jsonb_array_elements_text(coalesce(p_data -> 'requiredValidators', '[]'::jsonb)) v
       where coalesce(autorites -> v, '[]'::jsonb) ? me) then return true; end if;
  if p_status = 'validation_budgetaire' and coalesce(autorites -> 'RAF', '[]'::jsonb) ? me then return true; end if;
  return false;
end $$;

revoke execute on function public.achats_mon_id(), public.achats_a_role(text), public.achats_suis_demo(),
  public.achats_est_demo(text), public.achats_cle_reglages(),
  public.achats_voit_requete(text, text, text, timestamptz, jsonb) from public, anon;
grant execute on function public.achats_mon_id(), public.achats_a_role(text), public.achats_suis_demo(),
  public.achats_est_demo(text), public.achats_cle_reglages(),
  public.achats_voit_requete(text, text, text, timestamptz, jsonb) to authenticated, service_role;

-- 3. Profil de la personne connectée (rattache le compte à la 1re connexion)
create or replace function public.achats_moi()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v achats_utilisateurs%rowtype;
  mail text;
  confirme timestamptz;
begin
  if uid is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  select * into v from achats_utilisateurs where user_id = uid;
  if v.id is null then
    -- Rattachement uniquement si l'adresse du compte est confirmée : personne
    -- ne peut prendre le profil d'un autre en s'inscrivant avec son adresse.
    select email, email_confirmed_at into mail, confirme from auth.users where id = uid;
    if mail is not null and confirme is not null then
      update achats_utilisateurs set user_id = uid
        where lower(email) = lower(mail) and user_id is null
        returning * into v;
    end if;
  end if;
  if v.id is null then return null; end if;
  return jsonb_build_object('id', v.id, 'nom', v.nom, 'roles', to_jsonb(v.roles),
                            'fonction', v.fonction, 'demo', v.demo);
end $$;
revoke execute on function public.achats_moi() from public, anon;
grant execute on function public.achats_moi() to authenticated, service_role;

-- 4. Droits sur l'annuaire : noms et rôles de son propre monde, sans adresses
alter table public.achats_utilisateurs enable row level security;
revoke all on public.achats_utilisateurs from anon, authenticated;
grant select (id, nom, roles, fonction, demo, ordre) on public.achats_utilisateurs to authenticated;
grant all on public.achats_utilisateurs to service_role;
drop policy if exists achats_utilisateurs_lecture on public.achats_utilisateurs;
create policy achats_utilisateurs_lecture on public.achats_utilisateurs for select to authenticated
  using (public.achats_mon_id() is not null and demo = public.achats_suis_demo());

-- 5. Droits sur les requêtes -----------------------------------------------
drop policy if exists "Mode test - lecture des requetes" on public.requests;
drop policy if exists "Mode test - creation des requetes" on public.requests;
drop policy if exists "Mode test - mise a jour des requetes" on public.requests;
revoke all on public.requests from anon;
revoke all on public.requests from authenticated;
grant select, insert, update, delete on public.requests to authenticated;
revoke usage on sequence public.request_reference_number from anon;

drop policy if exists achats_requetes_lecture on public.requests;
create policy achats_requetes_lecture on public.requests for select to authenticated
  using (public.achats_voit_requete(requester_id, owner_id, status, deleted_at, data));
drop policy if exists achats_requetes_creation on public.requests;
create policy achats_requetes_creation on public.requests for insert to authenticated
  with check (public.achats_a_role('demandeur'));
drop policy if exists achats_requetes_modification on public.requests;
create policy achats_requetes_modification on public.requests for update to authenticated
  using (public.achats_voit_requete(requester_id, owner_id, status, deleted_at, data))
  with check (public.achats_voit_requete(requester_id, owner_id, status, deleted_at, data));
-- Seuls les brouillons peuvent être supprimés (garde existante).
drop policy if exists achats_requetes_suppression on public.requests;
create policy achats_requetes_suppression on public.requests for delete to authenticated
  using (public.achats_voit_requete(requester_id, owner_id, status, deleted_at, data)
         and (public.achats_a_role('admin') or requester_id = public.achats_mon_id()));

-- Ce que seul le serveur décide : l'auteur d'une requête, les décisions
-- réservées à l'Administration et l'auteur de chaque autorisation.
create or replace function public.achats_garde_requete()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me text;
  mon_nom text;
  est_admin boolean;
begin
  -- Service interne (tâches planifiées, migrations) : pas de compte.
  if auth.uid() is null then return NEW; end if;
  me := public.achats_mon_id();
  if me is null then
    raise exception 'Ce compte n''est rattaché à aucun profil Achats.' using errcode = '42501';
  end if;
  est_admin := public.achats_a_role('admin');

  if TG_OP = 'INSERT' then
    select nom into mon_nom from achats_utilisateurs where id = me;
    NEW.requester_id := me;
    NEW.requester_name := mon_nom;
    NEW.validation_administrative := 'en_attente';
    NEW.validated_by := null;
    NEW.validated_at := null;
    NEW.deleted_at := null;
    NEW.deleted_by := null;
    if exists (select 1 from jsonb_array_elements(coalesce(NEW.data -> 'approvals', '[]'::jsonb)) a
               where a ->> 'userId' is distinct from me) then
      raise exception 'Une autorisation ne peut être enregistrée qu''au nom de la personne connectée.'
        using errcode = '42501';
    end if;
    return NEW;
  end if;

  if NEW.requester_id is distinct from OLD.requester_id
     or NEW.requester_name is distinct from OLD.requester_name then
    raise exception 'Le demandeur d''une requête ne peut pas être changé.' using errcode = '42501';
  end if;
  if not est_admin and (
       NEW.validation_administrative is distinct from OLD.validation_administrative
       or NEW.validated_by is distinct from OLD.validated_by
       or NEW.validated_at is distinct from OLD.validated_at
       or NEW.deleted_at is distinct from OLD.deleted_at
       or NEW.deleted_by is distinct from OLD.deleted_by) then
    raise exception 'Validation administrative et corbeille réservées à l''Administrateur.'
      using errcode = '42501';
  end if;
  -- Toute autorisation nouvelle ou modifiée porte le nom de la personne connectée.
  if exists (
       select 1 from jsonb_array_elements(coalesce(NEW.data -> 'approvals', '[]'::jsonb)) a
       where a ->> 'userId' is distinct from me
         and not (coalesce(OLD.data -> 'approvals', '[]'::jsonb) @> jsonb_build_array(a))) then
    raise exception 'Une autorisation ne peut être enregistrée qu''au nom de la personne connectée.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;

drop trigger if exists requests_achats_garde on public.requests;
create trigger requests_achats_garde before insert or update on public.requests
  for each row execute function public.achats_garde_requete();

-- 6. Politique d'achat : lecture par les comptes Achats, écriture par
--    l'Administration, chacun dans son monde.
drop policy if exists "Mode test - lecture des parametres" on public.app_settings;
drop policy if exists "Mode test - creation des parametres" on public.app_settings;
drop policy if exists "Mode test - mise a jour des parametres" on public.app_settings;
revoke all on public.app_settings from anon;
revoke all on public.app_settings from authenticated;
grant select, insert, update on public.app_settings to authenticated;

drop policy if exists achats_reglages_lecture on public.app_settings;
create policy achats_reglages_lecture on public.app_settings for select to authenticated
  using (public.achats_mon_id() is not null and key = public.achats_cle_reglages());
drop policy if exists achats_reglages_creation on public.app_settings;
create policy achats_reglages_creation on public.app_settings for insert to authenticated
  with check (public.achats_a_role('admin') and key = public.achats_cle_reglages());
drop policy if exists achats_reglages_modification on public.app_settings;
create policy achats_reglages_modification on public.app_settings for update to authenticated
  using (public.achats_a_role('admin') and key = public.achats_cle_reglages())
  with check (public.achats_a_role('admin') and key = public.achats_cle_reglages());
