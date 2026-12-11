-- =====================================================================
-- Suivi Projets : charges par catégorie (référence : fichier
-- « Classification des charges Melifera 2024-2026 »).
--
--  * suivi_charge_categories : les catégories du fichier, avec leur nature
--    (charge fixe, charge variable, investissement, à vérifier).
--  * suivi_charges : une ligne par écriture de la feuille « Charges
--    classées » (date, pièce, libellé, montant FCFA, site, compte d'origine,
--    remarques). La colonne statut reprend la remarque du fichier :
--      compte            : comptée dans les totaux ;
--      doublon_possible  : comptée, mais signalée (à vérifier) ;
--      nul               : montant nul (sortie d'actif), comptée pour 0 ;
--      report            : report de l'exercice précédent, déjà compté
--                          l'année d'origine : affichée, jamais totalisée.
--    Les 50 doublons exacts signalés par le fichier ne sont pas importés.
--  * Droits : lecture réservée à la CEO (Isseu Cissé, rôle DG) et au
--    Président (Omar Cissé). Vérifié par la base (RLS + contrôle dans les
--    fonctions) : un autre compte ne lit rien, même hors de l'écran.
--    Aucune écriture depuis l'application : les données viennent du
--    fichier, importé par le script 2_.
--
-- Réexécutable.
-- =====================================================================

-- 1. Tables ---------------------------------------------------------------
create table if not exists public.suivi_charge_categories (
  id text primary key,
  libelle text not null unique,
  nature text not null check (nature in ('fixe', 'variable', 'investissement', 'a_verifier')),
  description text not null default '',
  ordre integer not null default 0
);

create table if not exists public.suivi_charges (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'classification-2024-2026',
  ligne integer not null,
  categorie_id text not null references public.suivi_charge_categories(id),
  annee integer not null check (annee between 2000 and 2100),
  date_charge date,
  piece text,
  libelle text not null default '',
  montant numeric(16, 0) not null check (montant >= 0),
  site text,
  compte_origine text,
  traitement text,
  statut text not null default 'compte'
    check (statut in ('compte', 'doublon_possible', 'nul', 'report')),
  remarque text,
  commentaire text,
  created_at timestamptz not null default now(),
  unique (source, ligne)
);
create index if not exists suivi_charges_categorie_date on public.suivi_charges (categorie_id, date_charge);

-- 2. Droit de lecture -------------------------------------------------------
-- DG (Isseu Cissé) ou Président (Omar Cissé) uniquement.
create or replace function public.suivi_voit_charges()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or suivi_est_president()
$$;
revoke all on function public.suivi_voit_charges() from public, anon;
grant execute on function public.suivi_voit_charges() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['suivi_charge_categories', 'suivi_charges'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

drop policy if exists suivi_charge_categories_lecture on public.suivi_charge_categories;
create policy suivi_charge_categories_lecture on public.suivi_charge_categories
  for select to authenticated using (public.suivi_voit_charges());
drop policy if exists suivi_charges_lecture on public.suivi_charges;
create policy suivi_charges_lecture on public.suivi_charges
  for select to authenticated using (public.suivi_voit_charges());

-- 3. Vue Charges ------------------------------------------------------------
-- Catégories, montants par catégorie et par mois (lignes datées et
-- comptées), contrôles (doublons possibles, reports exclus).
create or replace function public.suivi_charges_vue()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
begin
  if not suivi_voit_charges() then
    raise exception 'Les charges sont réservées à la CEO et au Président.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'libelle', c.libelle, 'nature', c.nature,
               'description', c.description, 'ordre', c.ordre) order by c.ordre)
      from suivi_charge_categories c), '[]'::jsonb),
    'mois', coalesce((
      select jsonb_agg(jsonb_build_object('categorie', x.categorie_id, 'mois', x.mois,
               'montant', x.montant, 'nb', x.nb) order by x.mois, x.categorie_id)
      from (select categorie_id, to_char(date_charge, 'YYYY-MM') mois, sum(montant) montant, count(*) nb
              from suivi_charges
             where statut <> 'report' and date_charge is not null
             group by 1, 2) x), '[]'::jsonb),
    'controle', jsonb_build_object(
      'lignes', (select count(*) from suivi_charges),
      'doublons_possibles', (select jsonb_build_object('nb', count(*), 'montant', coalesce(sum(montant), 0))
                               from suivi_charges where statut = 'doublon_possible'),
      'reports', (select jsonb_build_object('nb', count(*), 'montant', coalesce(sum(montant), 0))
                    from suivi_charges where statut = 'report'),
      'sans_date', (select count(*) from suivi_charges where statut <> 'report' and date_charge is null),
      'premiere', (select min(date_charge) from suivi_charges where statut <> 'report'),
      'derniere', (select max(date_charge) from suivi_charges where statut <> 'report'),
      'import', (select max(created_at) from suivi_charges))
  );
end $$;

-- Détail d'une catégorie (toutes les lignes, reports compris, signalés).
create or replace function public.suivi_charges_lignes(p_categorie text, p_annee integer default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
begin
  if not suivi_voit_charges() then
    raise exception 'Les charges sont réservées à la CEO et au Président.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'annee', l.annee, 'date', l.date_charge,
             'piece', l.piece, 'libelle', l.libelle, 'montant', l.montant, 'site', l.site,
             'compte', l.compte_origine, 'statut', l.statut, 'remarque', l.remarque,
             'commentaire', l.commentaire)
             order by l.date_charge desc nulls last, l.montant desc)
    from suivi_charges l
    where l.categorie_id = p_categorie and (p_annee is null or l.annee = p_annee)), '[]'::jsonb);
end $$;

revoke all on function public.suivi_charges_vue(), public.suivi_charges_lignes(text, integer) from public, anon;
grant execute on function public.suivi_charges_vue(), public.suivi_charges_lignes(text, integer) to authenticated;

-- 4. Droits dans le profil (affiche l'onglet Charges) -----------------------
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
      'viande_sortie', suivi_sort_viande()),
    'production', jsonb_build_object(
      'lecture', suivi_voit_production(),
      'objectifs', suivi_fixe_objectifs(),
      'saisie', suivi_saisit_production()),
    'charges', jsonb_build_object('lecture', suivi_voit_charges())
  )
  from suivi_profils p where p.id = auth.uid()
$$;

-- 5. Catégories du fichier ---------------------------------------------------
insert into public.suivi_charge_categories (id, libelle, nature, description, ordre) values
  ('A01', 'Mouvements à analyser', 'a_verifier', 'Montants importants dont la nature réelle doit être confirmée', 301),
  ('F01', 'Électricité (Woyofal / Senelec)', 'fixe', 'Recharges Woyofal et factures d''électricité de tous les sites', 1),
  ('F02', 'Eau (Sen''Eau)', 'fixe', 'Factures Sen''Eau et achats d''eau courants', 2),
  ('F03', 'Prestations mensuelles (personnel externe)', 'fixe', 'Prestations payées chaque mois aux mêmes prestataires', 3),
  ('F04', 'Loyers bureaux / coworking', 'fixe', 'Africaworks, coworking desk, salle de réunion', 4),
  ('F05', 'Location de terres', 'fixe', 'Baux de terres agricoles', 5),
  ('F06', 'Assurances', 'fixe', 'Assurances personnel, véhicules, multirisque', 6),
  ('F07', 'Honoraires comptables & accompagnement', 'fixe', 'Comptabilité, assistance sociale/fiscale, plans d''accompagnement annuels', 7),
  ('F08', 'Droits de timbre & frais administratifs', 'fixe', 'Timbres fiscaux mensuels et frais de timbre bancaires', 8),
  ('F09', 'Frais bancaires', 'fixe', 'Agios, frais de tenue de compte, taxes sur monnaie électronique', 9),
  ('F10', 'Impôts & taxes (patente)', 'fixe', 'Patente, licences et taxes annexes', 10),
  ('I01', 'Bâtiments & constructions', 'investissement', 'Matériaux, main d''œuvre et travaux de construction', 201),
  ('I02', 'Installations techniques & réseaux', 'investissement', 'Électricité, réseaux VDI/GTB, plomberie, solaire, paratonnerre, clôtures', 202),
  ('I03', 'Études, plans & topographie', 'investissement', 'Architecte, études d''exécution, levés topographiques, plans', 203),
  ('I04', 'Mobilier & aménagement', 'investissement', 'Mobilier, boiseries, ameublement', 204),
  ('I05', 'Matériel industriel & froid', 'investissement', 'Chambres froides, équipements de boucherie, groupes électrogènes, bascules', 205),
  ('I06', 'Matériel agricole & irrigation', 'investissement', 'Ensileuse, semoir, herse, cuves, réservoirs, irrigation', 206),
  ('I07', 'Matériel roulant', 'investissement', 'Tracteurs, camion, pelle chargeuse, moto', 207),
  ('I08', 'Matériel informatique & bureau', 'investissement', 'Ordinateurs, copieur, téléphone, climatiseurs', 208),
  ('I09', 'Logiciels & licences', 'investissement', 'Licences logicielles', 209),
  ('I10', 'Frais d''acquisition (douane)', 'investissement', 'Taxes et honoraires de douane, dédouanement', 210),
  ('I11', 'Actifs biologiques (cheptel & plants)', 'investissement', 'Vaches, veaux, plants de cocotiers / citronniers', 211),
  ('V01', 'Carburant & lubrifiants', 'variable', 'Gazoil, huile, cartouches — varie avec l''activité des engins', 101),
  ('V02', 'Fournitures de bureau & consommables', 'variable', 'Papeterie, cachets, carnets, copies, petit matériel informatique', 102),
  ('V03', 'Petit matériel & outillage', 'variable', 'Outils et consommables d''atelier de faible valeur', 103),
  ('V04', 'Tenues de travail & EPI', 'variable', 'Blouses, combinaisons, flocage, pressing', 104),
  ('V05', 'Entretien véhicules & engins', 'variable', 'Vidanges, mécanicien, pièces, lavage, pneus, péage', 105),
  ('V06', 'Entretien bâtiments & sites', 'variable', 'Fosses septiques, débouchage, démolitions, nettoyage, curage', 106),
  ('V07', 'Entretien matériel & équipements', 'variable', 'Réparation bascule, motopompe, chambres froides', 107),
  ('V08', 'Location ponctuelle de matériel', 'variable', 'Grue, semoir, ensileuse, coffrage, camion', 108),
  ('V09', 'Travaux agricoles de campagne', 'variable', 'Préparation des sols, semis, débroussaillage, irrigation, taille', 109),
  ('V10', 'Achats de bétail (bœufs)', 'variable', 'Achats de bœufs destinés à l''abattage / revente', 110),
  ('V11', 'Alimentation du bétail', 'variable', 'Concentrés, son et paille de riz, ensilage, aliments', 111),
  ('V12', 'Intrants agricoles', 'variable', 'Produits phytosanitaires, film d''ensilage, CO2', 112),
  ('V13', 'Frais vétérinaires & laissez-passer', 'variable', 'Laissez-passer vétérinaires, transport de bœufs', 113),
  ('V14', 'Transport & logistique sur achats', 'variable', 'Transport, livraison, fret, dépotage de conteneur', 114),
  ('V15', 'Communication & marketing', 'variable', 'Vidéo, supports de communication', 115),
  ('V16', 'Achats de matières premières', 'variable', 'Achats de matières premières et fournitures liées (comptes 601/602)', 116),
  ('V17', 'Achats de travaux & matériaux (à détailler)', 'variable', 'Compte 605800 : travaux, matériaux et équipements non détaillés', 117),
  ('V18', 'Déplacements', 'variable', 'Voyages et déplacements', 118),
  ('V19', 'Frais d''abattage', 'variable', 'Frais d''abattage des animaux', 119)
on conflict (id) do update set libelle = excluded.libelle, nature = excluded.nature,
  description = excluded.description, ordre = excluded.ordre;