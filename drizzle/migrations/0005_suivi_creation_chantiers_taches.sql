-- Suivi Projets : création des chantiers par la DG et des grandes tâches par
-- leur directeur, plus un champ « activité » sur le chantier.
--
-- Qui fait quoi (appliqué ici, dans la base) :
--   * la DG crée un chantier, nomme son directeur, fixe l'objectif, l'activité,
--     les livrables clés, la date finale et les sites ; elle peut le modifier ;
--   * le directeur crée et modifie les grandes tâches de SES chantiers
--     (responsable nommé, livrable vérifiable, échéance, critique oui/non) ;
--     la DG peut aussi corriger une tâche ;
--   * le chef de site n'assigne rien.
-- Additif : aucune donnée existante n'est modifiée ; les chantiers existants
-- gardent une activité vide (l'écran la déduit alors du nom, comme avant).

alter table public.suivi_chantiers
  add column if not exists activite text
    check (activite in ('embouche', 'ensilage', 'abattoir', 'ventes', 'aviculture', 'foncier', 'autres')),
  add column if not exists date_fin date,
  add column if not exists livrables text not null default '',
  add column if not exists cree_par uuid references public.suivi_profils(id);

-- ---------------------------------------------------------------------
-- Référentiel pour le formulaire de la DG : directeurs et sites.
-- ---------------------------------------------------------------------
create or replace function public.suivi_referentiel()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_a_role('dg') then
    raise exception 'Réservé à la Direction générale.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'directeurs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom) order by p.nom)
                   from suivi_profils p where exists (select 1 from suivi_roles r where r.user_id = p.id and r.role = 'directeur')), '[]'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nom', s.nom) order by s.nom) from suivi_sites s), '[]'::jsonb));
end $$;

-- Contrôles communs à la création et à la modification d'un chantier.
create or replace function public.suivi_verifier_chantier(
  p_nom text, p_activite text, p_directeur uuid, p_date_fin date, p_sites uuid[])
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_a_role('dg') then
    raise exception 'Seule la Direction générale crée ou modifie un chantier.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_nom, '')) = '' then raise exception 'Donnez un nom au chantier.'; end if;
  if p_activite is null or p_activite not in ('embouche', 'ensilage', 'abattoir', 'ventes', 'aviculture', 'foncier', 'autres') then
    raise exception 'Choisissez l''activité du chantier.';
  end if;
  if p_directeur is null or not exists (select 1 from suivi_roles where user_id = p_directeur and role = 'directeur') then
    raise exception 'Le directeur choisi n''a pas le rôle de directeur de chantier.';
  end if;
  if p_date_fin is null then raise exception 'Indiquez la date finale du chantier.'; end if;
  if exists (select 1 from unnest(coalesce(p_sites, '{}')) s where not exists (select 1 from suivi_sites where id = s)) then
    raise exception 'Site inconnu.';
  end if;
end $$;

create or replace function public.suivi_creer_chantier(
  p_nom text, p_objectif text, p_activite text, p_directeur uuid, p_date_fin date,
  p_livrables text default '', p_sites uuid[] default '{}')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  perform suivi_verifier_chantier(p_nom, p_activite, p_directeur, p_date_fin, p_sites);
  if btrim(coalesce(p_objectif, '')) = '' then raise exception 'Précisez l''objectif du chantier.'; end if;
  insert into suivi_chantiers (nom, objectif, activite, directeur_id, date_fin, livrables, cree_par)
    values (btrim(p_nom), btrim(p_objectif), p_activite, p_directeur, p_date_fin, btrim(coalesce(p_livrables, '')), auth.uid())
    returning id into v_id;
  insert into suivi_chantier_sites (chantier_id, site_id)
    select v_id, s from unnest(coalesce(p_sites, '{}')) s on conflict do nothing;
  perform suivi_journaliser(v_id, 'chantier',
    format('Chantier créé : directeur %s, date finale %s.',
           (select nom from suivi_profils where id = p_directeur), to_char(p_date_fin, 'DD/MM/YYYY')));
  return v_id;
end $$;

create or replace function public.suivi_modifier_chantier(
  p_chantier uuid, p_nom text, p_objectif text, p_activite text, p_directeur uuid, p_date_fin date,
  p_livrables text default '', p_sites uuid[] default '{}')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_old suivi_chantiers%rowtype;
begin
  perform suivi_verifier_chantier(p_nom, p_activite, p_directeur, p_date_fin, p_sites);
  if btrim(coalesce(p_objectif, '')) = '' then raise exception 'Précisez l''objectif du chantier.'; end if;
  select * into v_old from suivi_chantiers where id = p_chantier for update;
  if v_old.id is null then raise exception 'Chantier introuvable.'; end if;
  update suivi_chantiers set nom = btrim(p_nom), objectif = btrim(p_objectif), activite = p_activite,
    directeur_id = p_directeur, date_fin = p_date_fin, livrables = btrim(coalesce(p_livrables, ''))
    where id = p_chantier;
  delete from suivi_chantier_sites where chantier_id = p_chantier and site_id <> all (coalesce(p_sites, '{}'));
  insert into suivi_chantier_sites (chantier_id, site_id)
    select p_chantier, s from unnest(coalesce(p_sites, '{}')) s on conflict do nothing;
  perform suivi_journaliser(p_chantier, 'chantier',
    case when v_old.directeur_id is distinct from p_directeur
         then format('Fiche du chantier modifiée par la DG ; nouveau directeur : %s.', (select nom from suivi_profils where id = p_directeur))
         else 'Fiche du chantier modifiée par la DG.' end);
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- Grandes tâches : le directeur du chantier (ou la DG).
-- ---------------------------------------------------------------------
create or replace function public.suivi_verifier_tache(
  p_chantier uuid, p_nom text, p_responsable text, p_livrable text, p_echeance date)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not (suivi_dirige(p_chantier) or suivi_a_role('dg')) then
    raise exception 'Seul le directeur de ce chantier peut définir ses grandes tâches.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_nom, '')) = '' then raise exception 'Donnez un nom à la tâche.'; end if;
  if btrim(coalesce(p_responsable, '')) = '' then raise exception 'Nommez le responsable de la tâche.'; end if;
  if btrim(coalesce(p_livrable, '')) = '' then raise exception 'Décrivez le livrable qui prouvera que la tâche est faite.'; end if;
  if p_echeance is null then raise exception 'Indiquez l''échéance de la tâche.'; end if;
end $$;

create or replace function public.suivi_ajouter_tache(
  p_chantier uuid, p_nom text, p_responsable text, p_livrable text, p_echeance date, p_critique boolean default false)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  perform suivi_verifier_tache(p_chantier, p_nom, p_responsable, p_livrable, p_echeance);
  if p_echeance < current_date then raise exception 'L''échéance d''une nouvelle tâche ne peut pas être passée.'; end if;
  insert into suivi_taches (chantier_id, ordre, nom, responsable, livrable, echeance, critique)
    values (p_chantier, coalesce((select max(ordre) + 1 from suivi_taches where chantier_id = p_chantier), 1),
            btrim(p_nom), btrim(p_responsable), btrim(p_livrable), p_echeance, coalesce(p_critique, false))
    returning id into v_id;
  perform suivi_journaliser(p_chantier, 'tache',
    format('Nouvelle grande tâche « %s » : %s, échéance %s%s.', btrim(p_nom), btrim(p_responsable),
           to_char(p_echeance, 'DD/MM/YYYY'), case when p_critique then ', critique' else '' end));
  return v_id;
end $$;

create or replace function public.suivi_modifier_tache(
  p_tache uuid, p_nom text, p_responsable text, p_livrable text, p_echeance date, p_critique boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_old suivi_taches%rowtype;
begin
  select * into v_old from suivi_taches where id = p_tache for update;
  if v_old.id is null then raise exception 'Tâche introuvable.' using errcode = '42501'; end if;
  perform suivi_verifier_tache(v_old.chantier_id, p_nom, p_responsable, p_livrable, p_echeance);
  if v_old.validee then raise exception 'Le livrable de cette tâche est déjà validé : elle ne se modifie plus.'; end if;
  update suivi_taches set nom = btrim(p_nom), responsable = btrim(p_responsable), livrable = btrim(p_livrable),
    echeance = p_echeance, critique = coalesce(p_critique, false)
    where id = p_tache;
  perform suivi_journaliser(v_old.chantier_id, 'tache',
    case when v_old.echeance is distinct from p_echeance
         then format('Tâche « %s » modifiée ; échéance %s → %s.', btrim(p_nom), to_char(v_old.echeance, 'DD/MM/YYYY'), to_char(p_echeance, 'DD/MM/YYYY'))
         else format('Tâche « %s » modifiée.', btrim(p_nom)) end);
  return jsonb_build_object('ok', true);
end $$;

-- Retirer une tâche créée par erreur : seulement si rien n'en dépend.
create or replace function public.suivi_retirer_tache(p_tache uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_old suivi_taches%rowtype;
begin
  select * into v_old from suivi_taches where id = p_tache for update;
  if v_old.id is null then raise exception 'Tâche introuvable.' using errcode = '42501'; end if;
  if not (suivi_dirige(v_old.chantier_id) or suivi_a_role('dg')) then
    raise exception 'Seul le directeur de ce chantier peut retirer une tâche.' using errcode = '42501';
  end if;
  if v_old.validee or v_old.avancement > 0 or exists (select 1 from suivi_blocages where tache_id = p_tache) then
    raise exception 'Cette tâche a déjà un avancement ou un blocage : elle ne peut plus être retirée.';
  end if;
  delete from suivi_taches where id = p_tache;
  perform suivi_journaliser(v_old.chantier_id, 'tache', format('Tâche « %s » retirée.', v_old.nom));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.suivi_referentiel(),
  public.suivi_verifier_chantier(text, text, uuid, date, uuid[]),
  public.suivi_creer_chantier(text, text, text, uuid, date, text, uuid[]),
  public.suivi_modifier_chantier(uuid, text, text, text, uuid, date, text, uuid[]),
  public.suivi_verifier_tache(uuid, text, text, text, date),
  public.suivi_ajouter_tache(uuid, text, text, text, date, boolean),
  public.suivi_modifier_tache(uuid, text, text, text, date, boolean),
  public.suivi_retirer_tache(uuid)
  from public, anon;
revoke all on function public.suivi_verifier_chantier(text, text, uuid, date, uuid[]),
  public.suivi_verifier_tache(uuid, text, text, text, date) from authenticated;
grant execute on function public.suivi_referentiel(),
  public.suivi_creer_chantier(text, text, text, uuid, date, text, uuid[]),
  public.suivi_modifier_chantier(uuid, text, text, text, uuid, date, text, uuid[]),
  public.suivi_ajouter_tache(uuid, text, text, text, date, boolean),
  public.suivi_modifier_tache(uuid, text, text, text, date, boolean),
  public.suivi_retirer_tache(uuid)
  to authenticated;

-- ---------------------------------------------------------------------
-- La lecture des chantiers renvoie aussi activité, date finale, livrables
-- clés et identifiants des sites (mêmes droits qu'avant : RLS).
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
    'taches', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nom', t.nom, 'responsable', t.responsable, 'livrable', t.livrable,
              'echeance', t.echeance, 'critique', t.critique, 'validee', t.validee, 'avancement', t.avancement, 'maj_le', t.maj_le) order by t.ordre, t.echeance)
            from suivi_taches t where t.chantier_id = c.id), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(x order by x->>'cree_le' desc) from (
              select jsonb_build_object('id', p.id, 'date', p.date_point, 'cree_le', p.cree_le, 'tenable', p.tenable,
                     'avance', p.avance, 'bloque', p.bloque, 'auteur', pr.nom) x
              from suivi_points p join suivi_profils pr on pr.id = p.auteur_id
              where p.chantier_id = c.id order by p.cree_le desc limit 10) t), '[]'::jsonb),
    'blocages', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'tache_id', b.tache_id, 'cause', b.cause, 'critique', b.critique,
              'decision_attendue', b.decision_attendue, 'echeance_decision', b.echeance_decision, 'statut', b.statut,
              'signale_par', ps.nom, 'signale_le', b.signale_le, 'decision', b.decision, 'decide_par', pd.nom, 'decide_le', b.decide_le,
              'leve_par', pl.nom, 'leve_le', b.leve_le, 'leve_commentaire', b.leve_commentaire) order by b.signale_le desc)
            from suivi_blocages b
            join suivi_profils ps on ps.id = b.signale_par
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
