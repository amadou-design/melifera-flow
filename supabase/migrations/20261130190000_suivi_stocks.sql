-- =====================================================================
-- Suivi Projets : stocks d'aliment (élevage) et de viande (valorisation)
--
--  * Stock d'aliment par type et par site. Le responsable embouche (Maodo),
--    les ouvriers et le chef de site saisissent les ENTRÉES (achats,
--    récoltes de maralfalfa, livraisons). Les SORTIES sont déduites toutes
--    seules des distributions saisies dans l'élevage. Le responsable fait
--    un INVENTAIRE (stock compté le soir) qui remet le compteur à jour.
--    Jours de stock restants = stock / consommation moyenne des 14 derniers
--    jours. Valeur = stock × prix moyen d'achat (si un prix a été saisi).
--  * Stock de viande par morceau, géré par le responsable valorisation
--    (Gora) : entrées (découpe après abattage, reliée si on veut au bœuf
--    abattu ; achats), sorties (ventes, livraisons aux boucheries, que la
--    logistique — Souleymane — peut aussi saisir ; pertes), inventaire.
--    Valeur = stock × prix de référence du morceau.
--  * DG, Président et responsables lisent la vue Stocks (quantités,
--    valeurs, alertes).
--
-- Chaque saisie porte un identifiant d'opération créé par l'appareil : un
-- renvoi après une coupure réseau n'est jamais compté deux fois. Une saisie
-- ne se modifie pas : elle s'annule (auteur 48 h ou responsable).
-- Additif : aucune donnée existante n'est supprimée. Réexécutable.
-- =====================================================================

-- 1. Tables ---------------------------------------------------------------
create table if not exists public.suivi_stock_aliment_mvts (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null,
  site_id uuid not null references public.suivi_sites(id),
  aliment_id text not null references public.suivi_aliments(id),
  type text not null check (type in ('entree', 'inventaire')),
  quantite_kg numeric(10,1) not null check (quantite_kg >= 0 and quantite_kg <= 1000000),
  prix_kg numeric(10,2) check (prix_kg is null or (prix_kg >= 0 and prix_kg <= 1000000)),
  fournisseur text not null default '',
  date_mvt date not null,
  note text not null default '',
  auteur_id uuid not null references public.suivi_profils(id),
  saisie_le timestamptz not null default now(),
  recue_le timestamptz not null default now(),
  annule_le timestamptz,
  annule_par uuid references public.suivi_profils(id),
  check (type = 'inventaire' or quantite_kg > 0)
);
create index if not exists suivi_stock_aliment_site_idx
  on public.suivi_stock_aliment_mvts (site_id, aliment_id, date_mvt desc);
create index if not exists suivi_stock_aliment_op_idx on public.suivi_stock_aliment_mvts (operation_id);
-- Calcul des sorties : distributions par site, aliment et date.
create index if not exists suivi_rations_site_aliment_idx
  on public.suivi_rations (site_id, aliment_id, date_ration);

create table if not exists public.suivi_viande_morceaux (
  id text primary key,
  nom text not null check (btrim(nom) <> ''),
  categorie text not null check (categorie in ('boeuf', 'abats', 'volaille')),
  ordre integer not null default 100,
  prix_kg numeric(10,2) check (prix_kg is null or prix_kg >= 0),
  actif boolean not null default true
);
-- Prix de référence indicatifs (FCFA/kg), modifiables par le responsable valorisation.
insert into public.suivi_viande_morceaux (id, nom, categorie, ordre, prix_kg) values
  ('filet', 'Filet', 'boeuf', 1, 7000),
  ('faux_filet', 'Faux-filet / entrecôte', 'boeuf', 2, 6000),
  ('rumsteck', 'Rumsteck', 'boeuf', 3, 5500),
  ('gite', 'Gîte (cuisse)', 'boeuf', 4, 4500),
  ('epaule', 'Épaule / paleron', 'boeuf', 5, 4500),
  ('cotes', 'Plat de côtes', 'boeuf', 6, 4000),
  ('collier', 'Collier', 'boeuf', 7, 4000),
  ('jarret', 'Jarret', 'boeuf', 8, 3500),
  ('hachee', 'Viande hachée', 'boeuf', 9, 5000),
  ('os', 'Os à moelle / os', 'boeuf', 10, 1000),
  ('foie', 'Foie', 'abats', 20, 3500),
  ('coeur', 'Cœur', 'abats', 21, 2500),
  ('langue', 'Langue', 'abats', 22, 3500),
  ('tripes', 'Tripes (gras-double)', 'abats', 23, 2000),
  ('rognons', 'Rognons', 'abats', 24, 2500),
  ('queue', 'Queue', 'abats', 25, 3000),
  ('pieds', 'Pieds', 'abats', 26, 1500),
  ('poulet', 'Poulet entier', 'volaille', 40, 2800),
  ('cuisses', 'Cuisses de poulet', 'volaille', 41, 3000),
  ('blancs', 'Blancs de poulet', 'volaille', 42, 4000)
on conflict (id) do nothing;

create table if not exists public.suivi_viande_mvts (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null,
  morceau_id text not null references public.suivi_viande_morceaux(id),
  type text not null check (type in ('entree', 'sortie', 'inventaire')),
  motif text not null check (motif in ('decoupe', 'achat', 'vente', 'livraison', 'perte', 'inventaire', 'autre')),
  quantite_kg numeric(10,1) not null check (quantite_kg >= 0 and quantite_kg <= 100000),
  prix_kg numeric(10,2) check (prix_kg is null or (prix_kg >= 0 and prix_kg <= 1000000)),
  bovin_id uuid references public.suivi_bovins(id) on delete set null,
  client text not null default '',
  date_mvt date not null,
  note text not null default '',
  auteur_id uuid not null references public.suivi_profils(id),
  saisie_le timestamptz not null default now(),
  recue_le timestamptz not null default now(),
  annule_le timestamptz,
  annule_par uuid references public.suivi_profils(id),
  check (type = 'inventaire' or quantite_kg > 0),
  check ((type = 'inventaire') = (motif = 'inventaire'))
);
create index if not exists suivi_viande_mvts_idx on public.suivi_viande_mvts (morceau_id, date_mvt desc);
create index if not exists suivi_viande_mvts_op_idx on public.suivi_viande_mvts (operation_id);

-- 2. Droits ---------------------------------------------------------------
-- Gère le stock de viande : DG ou directeur de l'activité valorisation (Gora).
create or replace function public.suivi_gere_viande()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or (
    suivi_a_role('directeur')
    and exists (select 1 from suivi_profils where id = auth.uid() and 'valorisation' = any (activites)))
$$;

-- Peut sortir de la viande (ventes, livraisons) : + la logistique (Souleymane).
create or replace function public.suivi_sort_viande()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_gere_viande() or (
    suivi_a_role('directeur')
    and exists (select 1 from suivi_profils where id = auth.uid() and 'logistique' = any (activites)))
$$;

-- Lit la vue Stocks (aliment et viande, tous sites).
create or replace function public.suivi_voit_stocks()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or suivi_gere_elevage() or suivi_sort_viande()
$$;

revoke all on function public.suivi_gere_viande(), public.suivi_sort_viande(), public.suivi_voit_stocks()
  from public, anon;
grant execute on function public.suivi_gere_viande(), public.suivi_sort_viande(), public.suivi_voit_stocks()
  to authenticated;

do $$
declare t text;
begin
  foreach t in array array['suivi_stock_aliment_mvts', 'suivi_viande_morceaux', 'suivi_viande_mvts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

drop policy if exists suivi_stock_aliment_lecture on public.suivi_stock_aliment_mvts;
create policy suivi_stock_aliment_lecture on public.suivi_stock_aliment_mvts for select to authenticated
  using (public.suivi_voit_stocks() or public.suivi_saisit_elevage(site_id));
drop policy if exists suivi_viande_morceaux_lecture on public.suivi_viande_morceaux;
create policy suivi_viande_morceaux_lecture on public.suivi_viande_morceaux for select to authenticated
  using (public.suivi_voit_stocks());
drop policy if exists suivi_viande_mvts_lecture on public.suivi_viande_mvts;
create policy suivi_viande_mvts_lecture on public.suivi_viande_mvts for select to authenticated
  using (public.suivi_voit_stocks());

-- 3. Garde commune : une saisie ne se modifie pas, elle s'annule -----------
create or replace function public.suivi_stock_mvts_garde() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Une saisie de stock ne se supprime pas : annulez-la.';
  end if;
  if tg_op = 'UPDATE' then
    -- Seules évolutions permises : l'annulation, et le lien vers un bœuf
    -- retiré du registre (bovin_id remis à vide par la base).
    if (old.annule_le is not null and new.annule_le is distinct from old.annule_le)
       or (to_jsonb(new) - 'annule_le' - 'annule_par' - 'bovin_id') is distinct from (to_jsonb(old) - 'annule_le' - 'annule_par' - 'bovin_id')
       or (to_jsonb(new)->>'bovin_id' is not null and to_jsonb(new)->>'bovin_id' is distinct from to_jsonb(old)->>'bovin_id')
       or (old.annule_le is not null and new.annule_par is distinct from old.annule_par) then
      raise exception 'Une saisie de stock ne se modifie pas.';
    end if;
    return new;
  end if;
  if new.date_mvt > current_date + 1 then
    raise exception 'La date ne peut pas être dans le futur.';
  end if;
  if new.date_mvt < current_date - 60 then
    raise exception 'La date a plus de 60 jours : vérifiez la saisie.';
  end if;
  if auth.uid() is not null then new.auteur_id := auth.uid(); end if;
  new.recue_le := now();
  if new.saisie_le is null or new.saisie_le > now() + interval '5 minutes' then new.saisie_le := now(); end if;
  return new;
end $$;
drop trigger if exists suivi_stock_aliment_garde on public.suivi_stock_aliment_mvts;
create trigger suivi_stock_aliment_garde before insert or update or delete on public.suivi_stock_aliment_mvts
  for each row execute function public.suivi_stock_mvts_garde();
drop trigger if exists suivi_viande_mvts_garde on public.suivi_viande_mvts;
create trigger suivi_viande_mvts_garde before insert or update or delete on public.suivi_viande_mvts
  for each row execute function public.suivi_stock_mvts_garde();

-- 4. Calculs (fonctions internes, non appelables depuis l'application) ---
-- Stock d'aliment d'un site, par aliment.
--   base = dernier inventaire (compté le soir) ; sans inventaire, le stock
--   part de la première entrée. Sorties = distributions non annulées après
--   la base. Alerte : non_suivi (aucune entrée ni inventaire), incoherent
--   (stock négatif : faire un inventaire), critique (< 7 jours), bas
--   (< 14 jours), ok.
create or replace function public.suivi_stock_aliment_lignes(p_site uuid)
returns table (
  aliment_id text, nom text, ordre integer, stock_kg numeric, depuis date, base text,
  entrees_kg numeric, sorties_kg numeric, conso_jour numeric, jours_restants numeric,
  prix_kg numeric, valeur numeric, derniere_entree date, dernier_inventaire date, alerte text)
language sql stable security definer set search_path = public as $$
  with mv as (
    select * from suivi_stock_aliment_mvts m where m.site_id = p_site and m.annule_le is null
  ),
  inv as (
    select distinct on (m.aliment_id) m.aliment_id, m.date_mvt, m.quantite_kg
    from mv m where m.type = 'inventaire'
    order by m.aliment_id, m.date_mvt desc, m.recue_le desc
  ),
  ent as (
    select m.aliment_id, min(m.date_mvt) premiere, max(m.date_mvt) derniere
    from mv m where m.type = 'entree' group by m.aliment_id
  ),
  conso as (
    select r.aliment_id, sum(r.quantite_kg) / 14.0 kg
    from suivi_rations r
    where r.site_id = p_site and r.annulee_le is null
      and r.date_ration >= current_date - 14 and r.date_ration < current_date
    group by r.aliment_id
  ),
  b as (
    select a.id, a.nom, a.ordre, inv.date_mvt inv_date, inv.quantite_kg inv_kg,
           ent.premiere, ent.derniere, coalesce(conso.kg, 0) conso_jour,
           (inv.aliment_id is not null or ent.aliment_id is not null) suivi
    from suivi_aliments a
    left join inv on inv.aliment_id = a.id
    left join ent on ent.aliment_id = a.id
    left join conso on conso.aliment_id = a.id
    where inv.aliment_id is not null or ent.aliment_id is not null or conso.aliment_id is not null
  ),
  c as (
    select b.*,
      case when b.suivi then coalesce(b.inv_date, b.premiere - 1) end depuis_date,
      e.kg entrees, s.kg sorties, p.prix
    from b
    cross join lateral (
      select coalesce(sum(m.quantite_kg), 0) kg from mv m
      where m.aliment_id = b.id and m.type = 'entree' and (b.inv_date is null or m.date_mvt > b.inv_date)) e
    cross join lateral (
      select coalesce(sum(r.quantite_kg), 0) kg from suivi_rations r
      where b.suivi and r.site_id = p_site and r.aliment_id = b.id and r.annulee_le is null
        and r.date_ration > coalesce(b.inv_date, b.premiere - 1)) s
    cross join lateral (
      select sum(m.quantite_kg * m.prix_kg) / nullif(sum(m.quantite_kg), 0) prix from mv m
      where m.aliment_id = b.id and m.type = 'entree' and m.prix_kg is not null
        and m.date_mvt >= current_date - 365) p
  )
  select c.id, c.nom, c.ordre,
    case when c.suivi then coalesce(c.inv_kg, 0) + c.entrees - c.sorties end,
    c.depuis_date,
    case when not c.suivi then null when c.inv_date is not null then 'inventaire' else 'premiere_entree' end,
    case when c.suivi then c.entrees end,
    case when c.suivi then c.sorties end,
    round(c.conso_jour, 1),
    case when c.suivi and c.conso_jour > 0
      then round(greatest(coalesce(c.inv_kg, 0) + c.entrees - c.sorties, 0) / c.conso_jour, 1) end,
    round(c.prix, 2),
    case when c.suivi and c.prix is not null
      then round(greatest(coalesce(c.inv_kg, 0) + c.entrees - c.sorties, 0) * c.prix) end,
    c.derniere, c.inv_date,
    case
      when not c.suivi then 'non_suivi'
      when coalesce(c.inv_kg, 0) + c.entrees - c.sorties < 0 then 'incoherent'
      when c.conso_jour > 0 and (coalesce(c.inv_kg, 0) + c.entrees - c.sorties) / c.conso_jour < 7 then 'critique'
      when c.conso_jour > 0 and (coalesce(c.inv_kg, 0) + c.entrees - c.sorties) / c.conso_jour < 14 then 'bas'
      else 'ok'
    end
  from c
$$;

-- Stock de viande par morceau (même logique ; les sorties sont saisies).
--   rupture : stock à 0 alors que le morceau s'est vendu sur 30 jours ;
--   bas : moins de 3 jours de ventes.
create or replace function public.suivi_stock_viande_lignes()
returns table (
  morceau_id text, nom text, categorie text, ordre integer, stock_kg numeric, depuis date,
  entrees_kg numeric, sorties_kg numeric, sorties_jour numeric, jours_restants numeric,
  prix_kg numeric, valeur numeric, entrees_30j numeric, sorties_30j numeric, ventes_30j numeric,
  dernier_inventaire date, alerte text)
language sql stable security definer set search_path = public as $$
  with mv as (select * from suivi_viande_mvts m where m.annule_le is null),
  inv as (
    select distinct on (m.morceau_id) m.morceau_id, m.date_mvt, m.quantite_kg
    from mv m where m.type = 'inventaire'
    order by m.morceau_id, m.date_mvt desc, m.recue_le desc
  ),
  b as (
    select v.id, v.nom, v.categorie, v.ordre, v.prix_kg, inv.date_mvt inv_date, coalesce(inv.quantite_kg, 0) inv_kg,
      (select coalesce(sum(case when m.type = 'entree' then m.quantite_kg else 0 end), 0) from mv m
        where m.morceau_id = v.id and (inv.date_mvt is null or m.date_mvt > inv.date_mvt)) entrees,
      (select coalesce(sum(case when m.type = 'sortie' then m.quantite_kg else 0 end), 0) from mv m
        where m.morceau_id = v.id and (inv.date_mvt is null or m.date_mvt > inv.date_mvt)) sorties,
      (select coalesce(sum(m.quantite_kg), 0) / 14.0 from mv m
        where m.morceau_id = v.id and m.type = 'sortie' and m.motif in ('vente', 'livraison')
          and m.date_mvt >= current_date - 14 and m.date_mvt < current_date) sorties_jour,
      (select coalesce(sum(m.quantite_kg), 0) from mv m
        where m.morceau_id = v.id and m.type = 'entree' and m.date_mvt > current_date - 30) e30,
      (select coalesce(sum(m.quantite_kg), 0) from mv m
        where m.morceau_id = v.id and m.type = 'sortie' and m.date_mvt > current_date - 30) s30,
      (select coalesce(sum(m.quantite_kg * coalesce(m.prix_kg, v.prix_kg, 0)), 0) from mv m
        where m.morceau_id = v.id and m.type = 'sortie' and m.motif in ('vente', 'livraison')
          and m.date_mvt > current_date - 30) v30
    from suivi_viande_morceaux v
    left join inv on inv.morceau_id = v.id
    where v.actif or exists (select 1 from mv m where m.morceau_id = v.id)
  )
  select b.id, b.nom, b.categorie, b.ordre, b.inv_kg + b.entrees - b.sorties, b.inv_date,
    b.entrees, b.sorties, round(b.sorties_jour, 1),
    case when b.sorties_jour > 0 then round(greatest(b.inv_kg + b.entrees - b.sorties, 0) / b.sorties_jour, 1) end,
    b.prix_kg,
    case when b.prix_kg is not null then round(greatest(b.inv_kg + b.entrees - b.sorties, 0) * b.prix_kg) end,
    b.e30, b.s30, round(b.v30), b.inv_date,
    case
      when b.inv_kg + b.entrees - b.sorties < 0 then 'incoherent'
      when b.inv_kg + b.entrees - b.sorties = 0 and b.s30 > 0 then 'rupture'
      when b.sorties_jour > 0 and (b.inv_kg + b.entrees - b.sorties) / b.sorties_jour < 3 then 'bas'
      when b.inv_date is null and b.entrees = 0 and b.sorties = 0 then 'vide'
      else 'ok'
    end
  from b
$$;

revoke all on function public.suivi_stock_aliment_lignes(uuid), public.suivi_stock_viande_lignes()
  from public, anon, authenticated;

-- 5. Qui suis-je : ajoute les droits sur les stocks -----------------------
create or replace function public.suivi_moi()
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'nom', p.nom,
    'fonction', p.fonction,
    'roles', coalesce((select jsonb_agg(r.role order by r.role) from suivi_roles r where r.user_id = p.id), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom, 'activite', s.activite) order by s.nom)
                       from suivi_affectations a join suivi_sites s on s.id = a.site_id
                       where a.user_id = p.id and suivi_a_role('chef_site')), '[]'::jsonb),
    'elevage', jsonb_build_object(
      'gestion', suivi_gere_elevage(),
      'lecture', suivi_voit_elevage(),
      'saisie', suivi_gere_elevage() or exists (
        select 1 from suivi_affectations a where a.user_id = p.id and suivi_saisit_elevage(a.site_id))),
    'stocks', jsonb_build_object(
      'lecture', suivi_voit_stocks(),
      'viande_gestion', suivi_gere_viande(),
      'viande_sortie', suivi_sort_viande())
  )
  from suivi_profils p where p.id = auth.uid()
$$;

-- 6. Stock d'aliment : écran de saisie ------------------------------------
create or replace function public.suivi_stock_aliment(p_site uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_sites jsonb; v_site uuid := p_site; v_voit boolean := suivi_voit_stocks();
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom)
           order by (s.code = 'FERME') desc, s.nom), '[]'::jsonb)
    into v_sites
    from suivi_sites s
    where (suivi_saisit_elevage(s.id) or v_voit)
      and (s.code = 'FERME' or not (suivi_gere_elevage() or v_voit)
           or exists (select 1 from suivi_stock_aliment_mvts m where m.site_id = s.id)
           or exists (select 1 from suivi_bovins b where b.site_id = s.id and b.statut = 'present'));
  if jsonb_array_length(v_sites) = 0 then
    raise exception 'Vous n''avez pas accès au stock d''aliment.' using errcode = '42501';
  end if;
  if v_site is null then v_site := (v_sites->0->>'id')::uuid; end if;
  if not (suivi_saisit_elevage(v_site) or v_voit) then
    raise exception 'Site non autorisé.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sites', v_sites,
    'site', (select jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom) from suivi_sites s where s.id = v_site),
    'saisie', suivi_saisit_elevage(v_site),
    'gestion', suivi_gere_elevage(),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom) order by a.ordre, a.nom)
                 from suivi_aliments a where a.actif), '[]'::jsonb),
    'fournisseurs', coalesce((select jsonb_agg(f order by f) from (
                 select distinct m.fournisseur f from suivi_stock_aliment_mvts m
                 where m.site_id = v_site and m.fournisseur <> '' and m.date_mvt > current_date - 180) x), '[]'::jsonb),
    'lignes', coalesce((select jsonb_agg(to_jsonb(l) order by l.stock_kg is null, l.ordre, l.nom)
                 from suivi_stock_aliment_lignes(v_site) l), '[]'::jsonb),
    'mouvements', coalesce((select jsonb_agg(x order by x->>'date' desc, x->>'recue_le' desc) from (
                 select jsonb_build_object(
                   'operation', m.operation_id, 'type', m.type, 'date', m.date_mvt,
                   'fournisseur', m.fournisseur, 'note', m.note, 'auteur', pr.nom,
                   'recue_le', max(m.recue_le), 'annulee', bool_or(m.annule_le is not null),
                   'annulable', bool_and(m.annule_le is null)
                     and (suivi_gere_elevage() or (m.auteur_id = auth.uid() and max(m.recue_le) > now() - interval '48 hours')),
                   'lignes', jsonb_agg(jsonb_build_object('aliment', a.nom, 'kg', m.quantite_kg, 'prix_kg', m.prix_kg) order by a.ordre),
                   'montant', sum(m.quantite_kg * m.prix_kg)) x
                 from suivi_stock_aliment_mvts m
                 join suivi_aliments a on a.id = m.aliment_id
                 join suivi_profils pr on pr.id = m.auteur_id
                 where m.site_id = v_site and m.date_mvt > current_date - 45
                 group by m.operation_id, m.type, m.date_mvt, m.fournisseur, m.note, pr.nom, m.auteur_id
                 order by m.date_mvt desc, max(m.recue_le) desc limit 30) t), '[]'::jsonb)
  );
end $$;

-- Enregistre une réception (entrée) ou un inventaire, sur plusieurs aliments.
-- p_lignes : [{"aliment": "concentre", "quantite": 1000, "prix": 260}, …]
-- Idempotent : la même opération renvoyée n'est jamais comptée deux fois.
create or replace function public.suivi_enregistrer_stock_aliment(
  p_operation uuid, p_site uuid, p_type text, p_date date, p_lignes jsonb,
  p_fournisseur text default '', p_note text default '', p_saisie_le timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare l jsonb; v_kg numeric; v_prix numeric; v_n integer := 0;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if p_type not in ('entree', 'inventaire') then raise exception 'Type inconnu.'; end if;
  if p_type = 'entree' and not suivi_saisit_elevage(p_site) then
    raise exception 'Vous ne pouvez pas saisir le stock d''aliment sur ce site.' using errcode = '42501';
  end if;
  if p_type = 'inventaire' and not suivi_gere_elevage() then
    raise exception 'Seul le responsable de l''élevage fait l''inventaire.' using errcode = '42501';
  end if;
  if exists (select 1 from suivi_stock_aliment_mvts where operation_id = p_operation) then
    return jsonb_build_object('statut', 'deja_recue', 'operation', p_operation);
  end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Ajoutez au moins un aliment.';
  end if;
  for l in select * from jsonb_array_elements(p_lignes) loop
    if not exists (select 1 from suivi_aliments where id = l->>'aliment') then
      raise exception 'Aliment inconnu : %', l->>'aliment';
    end if;
    v_kg := nullif(l->>'quantite', '')::numeric;
    v_prix := nullif(l->>'prix', '')::numeric;
    if v_kg is null or v_kg < 0 or (p_type = 'entree' and v_kg = 0) then
      raise exception 'Quantité invalide pour %.', (select nom from suivi_aliments where id = l->>'aliment');
    end if;
    insert into suivi_stock_aliment_mvts (operation_id, site_id, aliment_id, type, quantite_kg, prix_kg,
      fournisseur, date_mvt, note, auteur_id, saisie_le)
    values (p_operation, p_site, l->>'aliment', p_type, v_kg, case when p_type = 'entree' then v_prix end,
      btrim(coalesce(p_fournisseur, '')), p_date, btrim(coalesce(p_note, '')), auth.uid(), p_saisie_le);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('statut', 'enregistree', 'operation', p_operation, 'lignes', v_n);
end $$;

-- 7. Stock de viande ----------------------------------------------------------
create or replace function public.suivi_stock_viande()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if not suivi_voit_stocks() then
    raise exception 'Vous n''avez pas accès au stock de viande.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gestion', suivi_gere_viande(),
    'sortie', suivi_sort_viande(),
    'lignes', coalesce((select jsonb_agg(to_jsonb(l) order by l.ordre) from suivi_stock_viande_lignes() l), '[]'::jsonb),
    'clients', coalesce((select jsonb_agg(c order by c) from (
                 select distinct m.client c from suivi_viande_mvts m
                 where m.client <> '' and m.date_mvt > current_date - 180) x), '[]'::jsonb),
    'abattus', coalesce((select jsonb_agg(jsonb_build_object('boucle', b.boucle, 'nom', b.nom, 'date', b.date_sortie)
                   order by b.date_sortie desc nulls last, b.boucle)
                 from (select * from suivi_bovins b where b.statut = 'abattu'
                       order by b.date_sortie desc nulls last limit 30) b), '[]'::jsonb),
    'mouvements', coalesce((select jsonb_agg(x order by x->>'date' desc, x->>'recue_le' desc) from (
                 select jsonb_build_object(
                   'operation', m.operation_id, 'type', m.type, 'motif', m.motif, 'date', m.date_mvt,
                   'client', m.client, 'boucle', b.boucle, 'note', m.note, 'auteur', pr.nom,
                   'recue_le', max(m.recue_le), 'annulee', bool_or(m.annule_le is not null),
                   'annulable', bool_and(m.annule_le is null)
                     and (suivi_gere_viande() or (m.auteur_id = auth.uid() and max(m.recue_le) > now() - interval '48 hours')),
                   'kg', sum(m.quantite_kg),
                   'lignes', jsonb_agg(jsonb_build_object('morceau', v.nom, 'kg', m.quantite_kg) order by v.ordre)) x
                 from suivi_viande_mvts m
                 join suivi_viande_morceaux v on v.id = m.morceau_id
                 join suivi_profils pr on pr.id = m.auteur_id
                 left join suivi_bovins b on b.id = m.bovin_id
                 where m.date_mvt > current_date - 45
                 group by m.operation_id, m.type, m.motif, m.date_mvt, m.client, b.boucle, m.note, pr.nom, m.auteur_id
                 order by m.date_mvt desc, max(m.recue_le) desc limit 40) t), '[]'::jsonb)
  );
end $$;

-- Enregistre une entrée, une sortie ou un inventaire de viande.
-- p_lignes : [{"morceau": "filet", "quantite": 6.5, "prix": 7000}, …]
create or replace function public.suivi_enregistrer_stock_viande(
  p_operation uuid, p_type text, p_motif text, p_date date, p_lignes jsonb,
  p_boucle text default '', p_client text default '', p_note text default '', p_saisie_le timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  l jsonb; v_kg numeric; v_prix numeric; v_n integer := 0; v_bovin uuid;
  v_boucle text := upper(btrim(coalesce(p_boucle, '')));
  v_motif text := case when p_type = 'inventaire' then 'inventaire' else p_motif end;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if p_type not in ('entree', 'sortie', 'inventaire') then raise exception 'Type inconnu.'; end if;
  if (p_type = 'entree' and v_motif not in ('decoupe', 'achat', 'autre'))
     or (p_type = 'sortie' and v_motif not in ('vente', 'livraison', 'perte', 'autre')) then
    raise exception 'Motif invalide.';
  end if;
  if p_type = 'sortie' and not suivi_sort_viande() then
    raise exception 'Vous ne pouvez pas sortir de la viande du stock.' using errcode = '42501';
  end if;
  if p_type <> 'sortie' and not suivi_gere_viande() then
    raise exception 'Seul le responsable valorisation saisit les entrées et l''inventaire.' using errcode = '42501';
  end if;
  if exists (select 1 from suivi_viande_mvts where operation_id = p_operation) then
    return jsonb_build_object('statut', 'deja_recue', 'operation', p_operation);
  end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Saisissez au moins un morceau.';
  end if;
  if v_boucle <> '' then
    select id into v_bovin from suivi_bovins where boucle = v_boucle
      order by (statut = 'abattu') desc, cree_le desc limit 1;
    if v_bovin is null then raise exception 'Boucle % inconnue dans le registre.', v_boucle; end if;
  end if;
  for l in select * from jsonb_array_elements(p_lignes) loop
    if not exists (select 1 from suivi_viande_morceaux where id = l->>'morceau') then
      raise exception 'Morceau inconnu : %', l->>'morceau';
    end if;
    v_kg := nullif(l->>'quantite', '')::numeric;
    v_prix := nullif(l->>'prix', '')::numeric;
    if v_kg is null or v_kg < 0 or (p_type <> 'inventaire' and v_kg = 0) then
      raise exception 'Quantité invalide pour %.', (select nom from suivi_viande_morceaux where id = l->>'morceau');
    end if;
    insert into suivi_viande_mvts (operation_id, morceau_id, type, motif, quantite_kg, prix_kg, bovin_id,
      client, date_mvt, note, auteur_id, saisie_le)
    values (p_operation, l->>'morceau', p_type, v_motif, v_kg, case when p_type <> 'inventaire' then v_prix end,
      v_bovin, case when p_type = 'sortie' then btrim(coalesce(p_client, '')) else '' end,
      p_date, btrim(coalesce(p_note, '')), auth.uid(), p_saisie_le);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('statut', 'enregistree', 'operation', p_operation, 'lignes', v_n);
end $$;

-- Prix de référence d'un morceau (valeur du stock).
create or replace function public.suivi_prix_morceau(p_morceau text, p_prix numeric)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not suivi_gere_viande() then
    raise exception 'Seul le responsable valorisation fixe les prix.' using errcode = '42501';
  end if;
  if p_prix is not null and (p_prix < 0 or p_prix > 1000000) then raise exception 'Prix invalide.'; end if;
  update suivi_viande_morceaux set prix_kg = p_prix where id = p_morceau;
  if not found then raise exception 'Morceau inconnu.'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Annule une opération de stock (toutes ses lignes) : auteur dans les 48 h
-- ou responsable (élevage pour l'aliment, valorisation pour la viande).
create or replace function public.suivi_annuler_stock(p_genre text, p_operation uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_auteur uuid; v_recue timestamptz; v_annule boolean;
begin
  if p_genre = 'aliment' then
    select auteur_id, max(recue_le), bool_or(annule_le is not null) into v_auteur, v_recue, v_annule
      from suivi_stock_aliment_mvts where operation_id = p_operation group by auteur_id;
  elsif p_genre = 'viande' then
    select auteur_id, max(recue_le), bool_or(annule_le is not null) into v_auteur, v_recue, v_annule
      from suivi_viande_mvts where operation_id = p_operation group by auteur_id;
  else
    raise exception 'Genre inconnu.';
  end if;
  if v_auteur is null then raise exception 'Saisie introuvable.'; end if;
  if v_annule then return jsonb_build_object('ok', true); end if;
  if not ((p_genre = 'aliment' and suivi_gere_elevage()) or (p_genre = 'viande' and suivi_gere_viande())
          or (v_auteur = auth.uid() and v_recue > now() - interval '48 hours')) then
    raise exception 'Seul l''auteur (dans les 48 h) ou le responsable peut annuler.' using errcode = '42501';
  end if;
  if p_genre = 'aliment' then
    update suivi_stock_aliment_mvts set annule_le = now(), annule_par = auth.uid() where operation_id = p_operation;
  else
    update suivi_viande_mvts set annule_le = now(), annule_par = auth.uid() where operation_id = p_operation;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 8. Vue Stocks (DG, Président, responsables) -----------------------------
create or replace function public.suivi_stocks()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_aliment jsonb; v_viande jsonb;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if not suivi_voit_stocks() then
    raise exception 'Vous n''avez pas accès aux stocks.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('site_id', s.id, 'site', s.nom) || to_jsonb(l)
           order by (s.code = 'FERME') desc, s.nom, l.stock_kg is null, l.ordre), '[]'::jsonb)
    into v_aliment
    from suivi_sites s
    cross join lateral suivi_stock_aliment_lignes(s.id) l
    where exists (select 1 from suivi_stock_aliment_mvts m where m.site_id = s.id)
       or exists (select 1 from suivi_rations r where r.site_id = s.id and r.date_ration >= current_date - 14);
  select coalesce(jsonb_agg(to_jsonb(l) order by l.ordre), '[]'::jsonb) into v_viande
    from suivi_stock_viande_lignes() l
    where l.alerte <> 'vide';
  return jsonb_build_object(
    'aliment', v_aliment,
    'viande', v_viande,
    'droits', jsonb_build_object(
      'aliment_saisie', suivi_gere_elevage(),
      'viande_gestion', suivi_gere_viande(),
      'viande_sortie', suivi_sort_viande()),
    'derniers', coalesce((select jsonb_agg(x order by x->>'date' desc, x->>'recue_le' desc) from (
        select * from (
          select jsonb_build_object('genre', 'aliment', 'type', m.type, 'motif', '', 'date', m.date_mvt,
                   'qui', pr.nom, 'tiers', m.fournisseur, 'kg', sum(m.quantite_kg),
                   'detail', string_agg(a.nom, ', ' order by a.ordre), 'recue_le', max(m.recue_le)) x
          from suivi_stock_aliment_mvts m join suivi_aliments a on a.id = m.aliment_id
          join suivi_profils pr on pr.id = m.auteur_id
          where m.annule_le is null and m.date_mvt > current_date - 30
          group by m.operation_id, m.type, m.date_mvt, pr.nom, m.fournisseur
          union all
          select jsonb_build_object('genre', 'viande', 'type', m.type, 'motif', m.motif, 'date', m.date_mvt,
                   'qui', pr.nom, 'tiers', m.client, 'kg', sum(m.quantite_kg),
                   'detail', string_agg(v.nom, ', ' order by v.ordre), 'recue_le', max(m.recue_le))
          from suivi_viande_mvts m join suivi_viande_morceaux v on v.id = m.morceau_id
          join suivi_profils pr on pr.id = m.auteur_id
          where m.annule_le is null and m.date_mvt > current_date - 30
          group by m.operation_id, m.type, m.motif, m.date_mvt, pr.nom, m.client
        ) u order by x->>'date' desc, x->>'recue_le' desc limit 12) t), '[]'::jsonb)
  );
end $$;

revoke all on function
  public.suivi_stock_aliment(uuid),
  public.suivi_enregistrer_stock_aliment(uuid, uuid, text, date, jsonb, text, text, timestamptz),
  public.suivi_stock_viande(),
  public.suivi_enregistrer_stock_viande(uuid, text, text, date, jsonb, text, text, text, timestamptz),
  public.suivi_prix_morceau(text, numeric),
  public.suivi_annuler_stock(text, uuid),
  public.suivi_stocks()
  from public, anon;
grant execute on function
  public.suivi_stock_aliment(uuid),
  public.suivi_enregistrer_stock_aliment(uuid, uuid, text, date, jsonb, text, text, timestamptz),
  public.suivi_stock_viande(),
  public.suivi_enregistrer_stock_viande(uuid, text, text, date, jsonb, text, text, text, timestamptz),
  public.suivi_prix_morceau(text, numeric),
  public.suivi_annuler_stock(text, uuid),
  public.suivi_stocks()
  to authenticated;
