-- Objectifs des BU (d'abord l'Immobilier de Bertrand Molière, fichier « SUIVI OBJ
-- IMMO ») : chaque objectif a ses tâches critiques (statut, porteur, priorité,
-- point de blocage). La météo de chaque objectif est calculée par l'app.
-- Lecture : CEO, Président et responsable de la BU. Mise à jour des tâches :
-- responsable de la BU et CEO. Réexécutable.

create table if not exists public.suivi_bu_objectifs (
  id uuid primary key default gen_random_uuid(),
  bu text not null references public.suivi_bu(id) on update cascade on delete cascade,
  bloc text not null default '',
  lieu text not null default '',
  objectif text not null,
  porteur text not null default '',
  -- Échéance retenue pour la météo : celle de l'objectif, sinon celle de l'action.
  echeance date,
  echeance_objectif date,
  echeance_action date,
  kpi text not null default '',
  ordre int not null default 0
);
create table if not exists public.suivi_bu_taches (
  id uuid primary key default gen_random_uuid(),
  objectif_id uuid not null references public.suivi_bu_objectifs(id) on delete cascade,
  nom text not null,
  porteur text not null default '',
  priorite text not null default '',
  statut text not null default 'non_demarree' check (statut in ('non_demarree', 'en_cours', 'terminee')),
  blocage text,
  ordre int not null default 0,
  maj_le timestamptz,
  maj_par uuid
);
create index if not exists suivi_bu_objectifs_bu on public.suivi_bu_objectifs(bu, ordre);
create index if not exists suivi_bu_taches_objectif on public.suivi_bu_taches(objectif_id, ordre);
grant all on public.suivi_bu_objectifs, public.suivi_bu_taches to service_role;
alter table public.suivi_bu_objectifs enable row level security;
alter table public.suivi_bu_taches enable row level security;
revoke all on public.suivi_bu_objectifs, public.suivi_bu_taches from anon, authenticated;

-- Droits -------------------------------------------------------------------
create or replace function public.suivi_est_responsable_bu(p_bu text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from suivi_bu b join suivi_invitations i on i.id = b.responsable
                  where b.id = p_bu and i.user_id = auth.uid() and auth.uid() is not null)
$$;
revoke all on function public.suivi_est_responsable_bu(text) from public, anon;
grant execute on function public.suivi_est_responsable_bu(text) to authenticated;

-- BU dont je suis responsable (menu).
create or replace function public.suivi_mes_bu()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nom', b.nom) order by b.ordre), '[]'::jsonb)
  from suivi_bu b join suivi_invitations i on i.id = b.responsable
  where i.user_id = auth.uid() and auth.uid() is not null
$$;
revoke all on function public.suivi_mes_bu() from public, anon;
grant execute on function public.suivi_mes_bu() to authenticated;

-- Une BU : responsable, droits, objectifs et tâches.
create or replace function public.suivi_bu_detail(p_bu text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b suivi_bu;
begin
  if not (suivi_voit_bu() or suivi_est_responsable_bu(p_bu)) then
    raise exception 'Réservé à la CEO, au Président et au responsable de la BU.' using errcode = '42501';
  end if;
  select * into b from suivi_bu where id = p_bu;
  if not found then
    raise exception 'BU inconnue.' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'bu', (select jsonb_build_object('id', b.id, 'nom', b.nom, 'description', b.description,
        'responsable', case when i.id is null then null else jsonb_build_object(
          'id', i.id, 'nom', coalesce(p.nom, i.nom), 'fonction', coalesce(p.fonction, i.fonction),
          'user_id', i.user_id, 'compte_actif', p.id is not null) end)
      from (select 1) x left join suivi_invitations i on i.id = b.responsable
      left join suivi_profils p on p.id = i.user_id),
    'droits', jsonb_build_object('modifier', suivi_a_role('dg') or suivi_est_responsable_bu(p_bu),
                                 'vue_ensemble', suivi_voit_bu()),
    'objectifs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'bloc', o.bloc, 'lieu', o.lieu, 'objectif', o.objectif, 'porteur', o.porteur,
        'echeance', o.echeance, 'echeance_objectif', o.echeance_objectif,
        'echeance_action', o.echeance_action, 'kpi', o.kpi,
        'taches', coalesce((select jsonb_agg(jsonb_build_object(
            'id', t.id, 'nom', t.nom, 'porteur', t.porteur, 'priorite', t.priorite,
            'statut', t.statut, 'blocage', t.blocage, 'maj_le', t.maj_le,
            'maj_par', (select nom from suivi_profils where id = t.maj_par)) order by t.ordre)
          from suivi_bu_taches t where t.objectif_id = o.id), '[]'::jsonb)
      ) order by o.ordre) from suivi_bu_objectifs o where o.bu = p_bu), '[]'::jsonb)
  );
end $$;
revoke all on function public.suivi_bu_detail(text) from public, anon;
grant execute on function public.suivi_bu_detail(text) to authenticated;

-- Mise à jour d'une tâche (statut, point de blocage).
create or replace function public.suivi_bu_maj_tache(p_tache uuid, p_statut text, p_blocage text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_bu text;
begin
  select o.bu into v_bu from suivi_bu_taches t join suivi_bu_objectifs o on o.id = t.objectif_id
   where t.id = p_tache;
  if v_bu is null then
    raise exception 'Tâche inconnue.' using errcode = 'P0002';
  end if;
  if not (suivi_a_role('dg') or suivi_est_responsable_bu(v_bu)) then
    raise exception 'Seuls la CEO et le responsable de la BU mettent à jour ces tâches.' using errcode = '42501';
  end if;
  if p_statut not in ('non_demarree', 'en_cours', 'terminee') then
    raise exception 'Statut inconnu : %', p_statut using errcode = '22023';
  end if;
  update suivi_bu_taches set statut = p_statut,
    blocage = nullif(btrim(coalesce(p_blocage, '')), ''), maj_le = now(), maj_par = auth.uid()
   where id = p_tache;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.suivi_bu_maj_tache(uuid, text, text) from public, anon;
grant execute on function public.suivi_bu_maj_tache(uuid, text, text) to authenticated;

-- Objectifs de l'Immobilier (fichier « SUIVI OBJ IMMO », 21/12/2026), posés une seule fois.
do $$
begin
  if exists (select 1 from public.suivi_bu_objectifs where bu = 'immobilier') then return; end if;
  create temp table _obj (n int, bloc text, lieu text, objectif text, porteur text, echeance date,
    echeance_objectif date, echeance_action date, kpi text) on commit drop;
  insert into _obj values
  (1, 'MELIFERA', 'Diacksao 1', 'Démarrage abattoir volaille en mode dégradé (système D)', 'Gora', '2026-08-01'::date, null::date, '2026-08-01'::date, 'Nombre tache critique réalisée'),
  (2, 'MELIFERA', 'Diacksao 1', 'Mise en conformité fonctionnelle de l''étable 1', 'Bertrand', '2026-08-01'::date, null::date, '2026-08-01'::date, 'Nombre tache critique réalisée'),
  (3, 'MELIFERA', 'Diacksao 1', 'Construction des zones d''ombres', 'Bertrand', '2026-08-01'::date, null::date, '2026-08-01'::date, 'Nombre tache critique réalisée'),
  (4, 'MELIFERA', 'Diacksao 1', 'Mise en service champs solaire', 'Bertrand', '2026-08-01'::date, null::date, '2026-08-01'::date, 'Nombre tache critique réalisée'),
  (5, 'MELIFERA', 'HLM Grand Yoff', 'Conception du nouveau projet HLM Grand Yoff', 'Bertrand', '2026-08-01'::date, null::date, '2026-08-01'::date, 'Nombre tache critique réalisée'),
  (6, 'MELIFERA', 'Sandiara 2', 'Finalisation de l''implantation de la ferme laitière', 'Bertrand', '2026-08-01'::date, null::date, '2026-08-01'::date, 'Nombre tache critique réalisée'),
  (7, 'MELIFERA', 'Kayar', 'Reprendre l''irrigation', 'Bertrand', '2026-08-01'::date, null::date, '2026-08-01'::date, 'Nombre tache critique réalisée'),
  (8, 'OMAWA', 'Promotion réalisation', 'Sécuriser les fonciers disponibles', '', '2026-09-01'::date, '2026-09-01'::date, null::date, '0/5'),
  (9, 'OMAWA', 'Gestion locative LCD', 'Régulariser le régime EHT (Etablissement Hotelier Touristique)', '', '2026-12-01'::date, '2026-12-01'::date, null::date, '0/5'),
  (10, 'OMAWA', 'Gestion locative LCD', 'Augmenter les revenus LCD 15%', '', '2026-08-01'::date, '2026-08-01'::date, null::date, ''),
  (11, 'OMAWA', 'Gestion locative LCD', 'Mise en place de la maintenance préventive', '', '2026-11-01'::date, '2026-11-01'::date, null::date, ''),
  (12, 'OMAWA', 'Promotion réalisation', 'Recruter un ingénieur chef de projet immo', '', '2026-08-01'::date, '2026-08-01'::date, null::date, '');
  create temp table _tac (n int, ordre int, nom text, porteur text, priorite text, statut text, blocage text) on commit drop;
  insert into _tac values
  (1, 1, 'Mettre en place des points d''eau pour le nettoyage', 'Bertrand', 'Priorité 1', 'en_cours', null),
  (1, 2, 'Mettre un surpresseur plus puissant', 'Bertrand', 'Priorité 1', 'non_demarree', 'Attente fin des travaux des point d''eau pour diagnostique'),
  (1, 3, 'Réhausser la machine à glace', 'Bertrand', 'Priorité 1', 'terminee', null),
  (1, 4, 'Pose de grilles sur les caniveaux', 'Bertrand', 'Priorité 1', 'en_cours', 'Attente fournitures complémentaires'),
  (2, 1, 'Pose des gouttières de l''étable 1', 'Bertrand', 'Priorité 1', 'terminee', null),
  (2, 2, 'Dépose des citernes et reprise de la plomberie', 'Bertrand', 'Priorité 1', 'non_demarree', null),
  (2, 3, 'Faire tranché d''évacuation eaux de pluie', 'Bertrand', 'Priorité 1', 'terminee', null),
  (2, 4, 'Vider la grande fosse', 'Bertrand', 'Priorité 1', 'terminee', null),
  (2, 5, 'Etaler le sable dans les étable', 'Bertrand', 'Priorité 1', 'terminee', null),
  (3, 1, 'Monter les zones d''ombres', 'Bertrand', 'Priorité 1', 'en_cours', null),
  (3, 2, 'Pose des gouttières sur zones d''ombres', 'Bertrand', 'Priorité 1', 'non_demarree', 'Début en fin de construction des zones d''ombres'),
  (4, 1, 'Construire le local batterie', 'Bertrand', 'Priorité 1', 'en_cours', null),
  (4, 2, 'Construire le local technique photovoltaique', 'Bertrand', 'Priorité 1', 'en_cours', null),
  (5, 1, 'Reprise des implantation intérieurs', 'Bertrand', 'Priorité 1', 'en_cours', 'Synthèse avec Emmanuel en cours'),
  (5, 2, 'Études structure', 'Bertrand', 'Priorité 1', 'en_cours', null),
  (5, 3, 'Chiffrage du Gros Œuvre', 'Bertrand', 'Priorité 1', 'non_demarree', null),
  (6, 1, 'Faire le relevé topo de Sandiara 2', 'Bertrand', 'Priorité 1', 'terminee', null),
  (6, 2, 'Faire l''implantation des bâtiments sur le site de Sandiara', 'Bertrand', 'Priorité 1', 'en_cours', null),
  (6, 3, 'Commander le matériel complémentaire des étables', 'Bertrand', 'Priorité 1', 'non_demarree', null),
  (7, 1, 'Installer une 2ème pompe à Laguna', 'Bertrand', 'Priorité 1', 'terminee', null),
  (8, 1, 'Réaliser l''audit juridique', '', '', 'en_cours', null),
  (8, 2, 'Faire le bornage géomètre et levé topo', '', '', 'non_demarree', null),
  (8, 3, 'Mise en place de sécurité physique (clôture…)', '', '', 'en_cours', null),
  (9, 1, 'Courrier DRT, dossiers agrément, taxe de séjour', '', '', 'non_demarree', 'Réunir les document administratif de la société "Omar Cissé"'),
  (10, 1, 'Modifier les annonces et la plateforme chanel management', '', '', 'terminee', null),
  (11, 1, 'Inventaire, planning, carnet prestataires', '', '', 'en_cours', null),
  (12, 1, 'Fiche de poste, diffusion, entretiens', '', '', 'en_cours', null);
  create temp table _ids on commit drop as
    select n, gen_random_uuid() id from _obj;
  insert into public.suivi_bu_objectifs (id, bu, bloc, lieu, objectif, porteur, echeance,
      echeance_objectif, echeance_action, kpi, ordre)
    select i.id, 'immobilier', o.bloc, o.lieu, o.objectif, o.porteur, o.echeance,
      o.echeance_objectif, o.echeance_action, o.kpi, o.n
    from _obj o join _ids i using (n);
  insert into public.suivi_bu_taches (objectif_id, nom, porteur, priorite, statut, blocage, ordre)
    select i.id, t.nom, t.porteur, t.priorite, t.statut, t.blocage, t.ordre
    from _tac t join _ids i using (n);
end $$;
