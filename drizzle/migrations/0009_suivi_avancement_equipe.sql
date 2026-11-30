-- =====================================================================
-- Suivi Projets : qui note l'avancement.
--
--   - Directeur du chantier : fait le point complet (avancement, météo,
--     blocage) et met à jour toutes les tâches de son chantier.
--   - Responsable d'une grande tâche (personne de l'équipe choisie par le
--     directeur) : voit le chantier et met à jour l'avancement de SES tâches,
--     avec un commentaire. Il ne valide pas le livrable.
--   - DG : peut faire le point et corriger l'avancement de n'importe quelle
--     tâche (correction tracée au journal). Elle ne se signale pas de blocage
--     à elle-même : elle décide.
--   - Président : lecture seule (inchangé).
-- Tout passe par des fonctions qui vérifient les droits ; tout est journalisé.
-- Migration additive et réexécutable.
-- =====================================================================

alter table public.suivi_taches
  add column if not exists responsable_id uuid references public.suivi_profils(id) on delete set null;
create index if not exists suivi_taches_responsable_idx on public.suivi_taches (responsable_id);

-- La personne est responsable d'au moins une tâche de ce chantier.
create or replace function public.suivi_responsable_de(p_chantier uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from suivi_taches where chantier_id = p_chantier and responsable_id = auth.uid())
$$;
revoke all on function public.suivi_responsable_de(uuid) from public, anon;
grant execute on function public.suivi_responsable_de(uuid) to authenticated;

-- Le responsable d'une tâche voit le chantier (et donc ses tâches, points, journal).
create or replace function public.suivi_voit_chantier(p_chantier uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_voit_tout() or suivi_dirige(p_chantier) or suivi_responsable_de(p_chantier)
$$;

-- L'équipe : personnes à qui confier une tâche (noms et fonctions seulement).
create or replace function public.suivi_equipe()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (suivi_a_role('directeur') or suivi_a_role('dg')) then
    raise exception 'Réservé aux directeurs et à la Direction générale.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom, 'fonction', p.fonction) order by p.nom)
                   from suivi_profils p
                   where not exists (select 1 from suivi_roles r where r.user_id = p.id and r.role::text = 'president')),
                  '[]'::jsonb);
end $$;
revoke all on function public.suivi_equipe() from public, anon;
grant execute on function public.suivi_equipe() to authenticated;

-- ---------------------------------------------------------------------
-- Création et modification des tâches : responsable choisi dans l'équipe.
-- ---------------------------------------------------------------------
drop function if exists public.suivi_ajouter_tache(uuid, text, text, text, date, boolean);
drop function if exists public.suivi_modifier_tache(uuid, text, text, text, date, boolean);

create or replace function public.suivi_nom_responsable(p_responsable text, p_responsable_id uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_nom text;
begin
  if p_responsable_id is null then return btrim(coalesce(p_responsable, '')); end if;
  select nom into v_nom from suivi_profils where id = p_responsable_id;
  if v_nom is null then raise exception 'Cette personne ne fait pas partie de l''équipe.'; end if;
  return v_nom;
end $$;
revoke all on function public.suivi_nom_responsable(text, uuid) from public, anon, authenticated;

create or replace function public.suivi_ajouter_tache(
  p_chantier uuid, p_nom text, p_responsable text, p_livrable text, p_echeance date,
  p_critique boolean default false, p_responsable_id uuid default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_resp text := suivi_nom_responsable(p_responsable, p_responsable_id);
begin
  perform suivi_verifier_tache(p_chantier, p_nom, v_resp, p_livrable, p_echeance);
  if p_echeance < current_date then raise exception 'L''échéance d''une nouvelle tâche ne peut pas être passée.'; end if;
  insert into suivi_taches (chantier_id, ordre, nom, responsable, responsable_id, livrable, echeance, critique)
    values (p_chantier, coalesce((select max(ordre) + 1 from suivi_taches where chantier_id = p_chantier), 1),
            btrim(p_nom), v_resp, p_responsable_id, btrim(p_livrable), p_echeance, coalesce(p_critique, false))
    returning id into v_id;
  perform suivi_journaliser(p_chantier, 'tache',
    format('Nouvelle grande tâche « %s » : %s, échéance %s%s.', btrim(p_nom), v_resp,
           to_char(p_echeance, 'DD/MM/YYYY'), case when p_critique then ', critique' else '' end));
  return v_id;
end $$;

create or replace function public.suivi_modifier_tache(
  p_tache uuid, p_nom text, p_responsable text, p_livrable text, p_echeance date,
  p_critique boolean default false, p_responsable_id uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_old suivi_taches%rowtype; v_resp text := suivi_nom_responsable(p_responsable, p_responsable_id);
begin
  select * into v_old from suivi_taches where id = p_tache for update;
  if v_old.id is null then raise exception 'Tâche introuvable.' using errcode = '42501'; end if;
  perform suivi_verifier_tache(v_old.chantier_id, p_nom, v_resp, p_livrable, p_echeance);
  if v_old.validee then raise exception 'Le livrable de cette tâche est déjà validé : elle ne se modifie plus.'; end if;
  update suivi_taches set nom = btrim(p_nom), responsable = v_resp, responsable_id = p_responsable_id,
    livrable = btrim(p_livrable), echeance = p_echeance, critique = coalesce(p_critique, false)
    where id = p_tache;
  perform suivi_journaliser(v_old.chantier_id, 'tache',
    case when v_old.echeance is distinct from p_echeance
         then format('Tâche « %s » modifiée ; échéance %s → %s.', btrim(p_nom), to_char(v_old.echeance, 'DD/MM/YYYY'), to_char(p_echeance, 'DD/MM/YYYY'))
         else format('Tâche « %s » modifiée.', btrim(p_nom)) end);
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.suivi_ajouter_tache(uuid, text, text, text, date, boolean, uuid),
  public.suivi_modifier_tache(uuid, text, text, text, date, boolean, uuid) from public, anon;
grant execute on function public.suivi_ajouter_tache(uuid, text, text, text, date, boolean, uuid),
  public.suivi_modifier_tache(uuid, text, text, text, date, boolean, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Mise à jour rapide d'une tâche : avancement + commentaire.
-- ---------------------------------------------------------------------
create or replace function public.suivi_maj_tache(
  p_tache uuid, p_avancement integer, p_validee boolean default null, p_commentaire text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_old suivi_taches%rowtype;
  v_dir boolean; v_dg boolean; v_resp boolean;
  v_com text := btrim(coalesce(p_commentaire, ''));
  v_val boolean;
begin
  select * into v_old from suivi_taches where id = p_tache for update;
  if v_old.id is null then raise exception 'Tâche introuvable.' using errcode = '42501'; end if;
  v_dir := suivi_dirige(v_old.chantier_id);
  v_dg := suivi_a_role('dg');
  v_resp := v_old.responsable_id is not null and v_old.responsable_id = auth.uid();
  if not (v_dir or v_dg or v_resp) then
    raise exception 'Seuls le responsable de la tâche, le directeur du chantier et la DG mettent à jour l''avancement.'
      using errcode = '42501';
  end if;
  if p_avancement is null or p_avancement < 0 or p_avancement > 100 then
    raise exception 'L''avancement doit être compris entre 0 et 100 %%.';
  end if;
  if v_old.validee then raise exception 'Le livrable de cette tâche est déjà validé.'; end if;
  -- Seuls le directeur et la DG valident le livrable ; le responsable signale 100 %.
  v_val := case when (v_dir or v_dg) then coalesce(p_validee, false) else false end;
  if v_val and p_avancement < 100 then
    raise exception 'Un livrable validé correspond à une tâche à 100 %%.';
  end if;
  update suivi_taches set avancement = p_avancement, validee = v_val where id = p_tache;
  if v_com <> '' or (v_dg and not v_dir and not v_resp) then
    perform suivi_journaliser(v_old.chantier_id, 'tache',
      format('%s « %s »%s', case when v_dg and not v_dir and not v_resp then 'Correction de la DG sur' else 'Commentaire sur' end,
             v_old.nom, case when v_com <> '' then ' : ' || v_com else '.' end));
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.suivi_maj_tache(uuid, integer, boolean, text) from public, anon;
grant execute on function public.suivi_maj_tache(uuid, integer, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- Point d'avancement complet : directeur du chantier ou DG.
-- ---------------------------------------------------------------------
create or replace function public.suivi_point_chantier(
  p_chantier uuid, p_tache uuid, p_avancement integer, p_validee boolean, p_tenable public.suivi_tenable,
  p_avance text default '', p_cause text default null, p_decision_attendue text default null,
  p_echeance_decision date default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_blocage uuid; v_cause text := btrim(coalesce(p_cause, '')); v_dir boolean := suivi_dirige(p_chantier);
begin
  if not (v_dir or suivi_a_role('dg')) then
    raise exception 'Seuls le directeur du chantier et la DG font le point.' using errcode = '42501';
  end if;
  if not exists (select 1 from suivi_chantiers where id = p_chantier) then
    raise exception 'Chantier introuvable.' using errcode = '42501';
  end if;
  if v_cause <> '' and not v_dir then
    raise exception 'La DG ne signale pas de blocage : elle décide directement.';
  end if;
  if p_tache is not null then
    if p_avancement is null or p_avancement < 0 or p_avancement > 100 then
      raise exception 'L''avancement doit être compris entre 0 et 100 %%.';
    end if;
    update suivi_taches set avancement = p_avancement, validee = coalesce(p_validee, validee)
    where id = p_tache and chantier_id = p_chantier and not validee;
    if not found then raise exception 'Tâche introuvable dans ce chantier, ou livrable déjà validé.'; end if;
  end if;
  if v_cause <> '' then
    if btrim(coalesce(p_decision_attendue, '')) = '' then raise exception 'Précisez la décision attendue de la DG.'; end if;
    if p_echeance_decision is null then raise exception 'Indiquez la date limite de la décision.'; end if;
  end if;
  insert into suivi_points (chantier_id, tache_id, auteur_id, tenable, avance, bloque)
  values (p_chantier, p_tache, auth.uid(), p_tenable, btrim(coalesce(p_avance, '')), v_cause);
  if v_cause <> '' then
    insert into suivi_blocages (chantier_id, tache_id, cause, critique, decision_attendue, echeance_decision, signale_par)
    values (p_chantier, p_tache, v_cause, p_tenable = 'rouge', btrim(p_decision_attendue), p_echeance_decision, auth.uid())
    returning id into v_blocage;
  end if;
  return jsonb_build_object('ok', true, 'blocage_id', v_blocage);
end $$;

-- ---------------------------------------------------------------------
-- Lecture : chaque tâche indique l'identifiant de son responsable.
-- ---------------------------------------------------------------------
create or replace function public.suivi_chantiers()
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'nom', c.nom, 'objectif', c.objectif,
    'activite', c.activite, 'date_fin', c.date_fin, 'livrables', c.livrables,
    'site_ids', coalesce((select jsonb_agg(cs.site_id) from suivi_chantier_sites cs where cs.chantier_id = c.id), '[]'::jsonb),
    'directeur', jsonb_build_object('id', d.id, 'nom', d.nom),
    'sites', coalesce((select jsonb_agg(s.nom order by s.nom) from suivi_chantier_sites cs join suivi_sites s on s.id = cs.site_id where cs.chantier_id = c.id), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'libelle', l.libelle,
              'tetes', (select count(*) from suivi_bovins b where b.lot_id = l.id)) order by l.code)
            from suivi_lots l where l.chantier_id = c.id), '[]'::jsonb),
    'taches', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nom', t.nom, 'responsable', t.responsable,
              'responsable_id', t.responsable_id, 'livrable', t.livrable,
              'echeance', t.echeance, 'critique', t.critique, 'validee', t.validee, 'avancement', t.avancement, 'maj_le', t.maj_le) order by t.ordre, t.echeance)
            from suivi_taches t where t.chantier_id = c.id), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(x order by x->>'cree_le' desc) from (
              select jsonb_build_object('id', p.id, 'date', p.date_point, 'cree_le', p.cree_le, 'tenable', p.tenable,
                     'avance', p.avance, 'bloque', p.bloque, 'auteur', pr.nom) x
              from suivi_points p left join suivi_profils pr on pr.id = p.auteur_id
              where p.chantier_id = c.id order by p.cree_le desc limit 10) t), '[]'::jsonb),
    'blocages', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'tache_id', b.tache_id, 'cause', b.cause, 'critique', b.critique,
              'decision_attendue', b.decision_attendue, 'echeance_decision', b.echeance_decision, 'statut', b.statut,
              'signale_par', ps.nom, 'signale_le', b.signale_le, 'decision', b.decision, 'decide_par', pd.nom, 'decide_le', b.decide_le,
              'leve_par', pl.nom, 'leve_le', b.leve_le, 'leve_commentaire', b.leve_commentaire) order by b.signale_le desc)
            from suivi_blocages b
            left join suivi_profils ps on ps.id = b.signale_par
            left join suivi_profils pd on pd.id = b.decide_par
            left join suivi_profils pl on pl.id = b.leve_par
            where b.chantier_id = c.id), '[]'::jsonb),
    'journal', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
              select jsonb_build_object('at', j.at, 'type', j.type, 'texte', j.texte, 'auteur', pj.nom) x
              from suivi_journal j left join suivi_profils pj on pj.id = j.auteur_id
              where j.chantier_id = c.id order by j.at desc limit 30) t), '[]'::jsonb)
  ) order by c.nom), '[]'::jsonb)
  from suivi_chantiers c left join suivi_profils d on d.id = c.directeur_id
$$;

-- Le responsable d'une tâche voit aussi le nom des autres personnes du chantier.
create or replace function public.suivi_voit_profil(p_profil uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_profil = auth.uid()
    or public.suivi_voit_tout()
    or exists (select 1 from suivi_affectations a join suivi_affectations b on b.site_id = a.site_id
               where a.user_id = auth.uid() and b.user_id = p_profil)
    or exists (select 1 from suivi_chantiers c where c.directeur_id = p_profil and public.suivi_voit_chantier(c.id))
    or exists (select 1 from suivi_taches t where t.responsable_id = p_profil and public.suivi_voit_chantier(t.chantier_id))
    or exists (select 1 from suivi_points x where x.auteur_id = p_profil and public.suivi_voit_chantier(x.chantier_id))
    or exists (select 1 from suivi_journal j where j.auteur_id = p_profil and public.suivi_voit_chantier(j.chantier_id))
    or exists (select 1 from suivi_blocages k where p_profil in (k.signale_par, k.decide_par, k.leve_par) and public.suivi_voit_chantier(k.chantier_id))
    or exists (select 1 from suivi_pesees s where s.auteur_id = p_profil and public.suivi_voit_bovin(s.bovin_id))
$$;
