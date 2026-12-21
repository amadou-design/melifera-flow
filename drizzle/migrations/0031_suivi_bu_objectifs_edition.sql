-- Objectifs des BU : le responsable de la BU (Bertrand pour l'Immobilier) et la
-- CEO ajoutent, modifient et retirent des objectifs (par site ou activité) et
-- leurs tâches critiques, avec un délai par tâche. Réexécutable.

alter table public.suivi_bu_taches add column if not exists echeance date;
alter table public.suivi_bu_objectifs add column if not exists cree_par uuid;
alter table public.suivi_bu_objectifs add column if not exists maj_le timestamptz;

create or replace function public.suivi_bu_peut_modifier(p_bu text)
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or suivi_est_responsable_bu(p_bu)
$$;
revoke all on function public.suivi_bu_peut_modifier(text) from public, anon;
grant execute on function public.suivi_bu_peut_modifier(text) to authenticated;

-- Ajouter (p_id null) ou modifier un objectif.
create or replace function public.suivi_bu_enregistrer_objectif(
  p_bu text, p_id uuid, p_bloc text, p_lieu text, p_objectif text, p_porteur text,
  p_echeance date, p_kpi text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_bu text;
begin
  if p_id is not null then
    select bu into v_bu from suivi_bu_objectifs where id = p_id;
    if v_bu is null then raise exception 'Objectif inconnu.' using errcode = 'P0002'; end if;
  else
    v_bu := p_bu;
    if not exists (select 1 from suivi_bu where id = v_bu) then
      raise exception 'BU inconnue.' using errcode = 'P0002';
    end if;
  end if;
  if not suivi_bu_peut_modifier(v_bu) then
    raise exception 'Seuls la CEO et le responsable de la BU modifient ces objectifs.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_objectif, '')), '') is null then
    raise exception 'Indiquez l''objectif.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_lieu, '')), '') is null then
    raise exception 'Indiquez le site ou l''activité.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into suivi_bu_objectifs (bu, bloc, lieu, objectif, porteur, echeance, echeance_objectif,
        kpi, ordre, cree_par, maj_le)
    values (v_bu, upper(btrim(coalesce(p_bloc, ''))), btrim(p_lieu), btrim(p_objectif),
        btrim(coalesce(p_porteur, '')), p_echeance, p_echeance, btrim(coalesce(p_kpi, '')),
        coalesce((select max(ordre) + 1 from suivi_bu_objectifs where bu = v_bu), 1), auth.uid(), now())
    returning id into v_id;
  else
    update suivi_bu_objectifs set bloc = upper(btrim(coalesce(p_bloc, ''))), lieu = btrim(p_lieu),
        objectif = btrim(p_objectif), porteur = btrim(coalesce(p_porteur, '')),
        echeance = p_echeance, echeance_objectif = p_echeance,
        echeance_action = case when p_echeance is distinct from echeance then null else echeance_action end,
        kpi = btrim(coalesce(p_kpi, '')), maj_le = now()
     where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;
revoke all on function public.suivi_bu_enregistrer_objectif(text, uuid, text, text, text, text, date, text) from public, anon;
grant execute on function public.suivi_bu_enregistrer_objectif(text, uuid, text, text, text, text, date, text) to authenticated;

create or replace function public.suivi_bu_supprimer_objectif(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_bu text;
begin
  select bu into v_bu from suivi_bu_objectifs where id = p_id;
  if v_bu is null then raise exception 'Objectif inconnu.' using errcode = 'P0002'; end if;
  if not suivi_bu_peut_modifier(v_bu) then
    raise exception 'Seuls la CEO et le responsable de la BU modifient ces objectifs.' using errcode = '42501';
  end if;
  delete from suivi_bu_objectifs where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.suivi_bu_supprimer_objectif(uuid) from public, anon;
grant execute on function public.suivi_bu_supprimer_objectif(uuid) to authenticated;

-- Ajouter (p_id null) ou modifier une tâche critique.
create or replace function public.suivi_bu_enregistrer_tache(
  p_objectif uuid, p_id uuid, p_nom text, p_porteur text, p_priorite text, p_echeance date,
  p_statut text, p_blocage text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_bu text; v_obj uuid; v_id uuid;
begin
  if p_id is not null then
    select objectif_id into v_obj from suivi_bu_taches where id = p_id;
    if v_obj is null then raise exception 'Tâche inconnue.' using errcode = 'P0002'; end if;
  else
    v_obj := p_objectif;
  end if;
  select bu into v_bu from suivi_bu_objectifs where id = v_obj;
  if v_bu is null then raise exception 'Objectif inconnu.' using errcode = 'P0002'; end if;
  if not suivi_bu_peut_modifier(v_bu) then
    raise exception 'Seuls la CEO et le responsable de la BU modifient ces objectifs.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_nom, '')), '') is null then
    raise exception 'Indiquez la tâche.' using errcode = '22023';
  end if;
  if coalesce(p_statut, 'non_demarree') not in ('non_demarree', 'en_cours', 'terminee') then
    raise exception 'Statut inconnu : %', p_statut using errcode = '22023';
  end if;
  if p_id is null then
    insert into suivi_bu_taches (objectif_id, nom, porteur, priorite, echeance, statut, blocage, ordre, maj_le, maj_par)
    values (v_obj, btrim(p_nom), btrim(coalesce(p_porteur, '')), btrim(coalesce(p_priorite, '')), p_echeance,
        coalesce(p_statut, 'non_demarree'), nullif(btrim(coalesce(p_blocage, '')), ''),
        coalesce((select max(ordre) + 1 from suivi_bu_taches where objectif_id = v_obj), 1), now(), auth.uid())
    returning id into v_id;
  else
    update suivi_bu_taches set nom = btrim(p_nom), porteur = btrim(coalesce(p_porteur, '')),
        priorite = btrim(coalesce(p_priorite, '')), echeance = p_echeance,
        statut = coalesce(p_statut, statut), blocage = nullif(btrim(coalesce(p_blocage, '')), ''),
        maj_le = now(), maj_par = auth.uid()
     where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;
revoke all on function public.suivi_bu_enregistrer_tache(uuid, uuid, text, text, text, date, text, text) from public, anon;
grant execute on function public.suivi_bu_enregistrer_tache(uuid, uuid, text, text, text, date, text, text) to authenticated;

create or replace function public.suivi_bu_supprimer_tache(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_bu text;
begin
  select o.bu into v_bu from suivi_bu_taches t join suivi_bu_objectifs o on o.id = t.objectif_id where t.id = p_id;
  if v_bu is null then raise exception 'Tâche inconnue.' using errcode = 'P0002'; end if;
  if not suivi_bu_peut_modifier(v_bu) then
    raise exception 'Seuls la CEO et le responsable de la BU modifient ces objectifs.' using errcode = '42501';
  end if;
  delete from suivi_bu_taches where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.suivi_bu_supprimer_tache(uuid) from public, anon;
grant execute on function public.suivi_bu_supprimer_tache(uuid) to authenticated;

-- Détail d'une BU : ajoute le délai de chaque tâche.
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
    'droits', jsonb_build_object('modifier', suivi_bu_peut_modifier(p_bu),
                                 'vue_ensemble', suivi_voit_bu()),
    'objectifs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'bloc', o.bloc, 'lieu', o.lieu, 'objectif', o.objectif, 'porteur', o.porteur,
        'echeance', o.echeance, 'echeance_objectif', o.echeance_objectif,
        'echeance_action', o.echeance_action, 'kpi', o.kpi,
        'taches', coalesce((select jsonb_agg(jsonb_build_object(
            'id', t.id, 'nom', t.nom, 'porteur', t.porteur, 'priorite', t.priorite,
            'echeance', t.echeance,
            'statut', t.statut, 'blocage', t.blocage, 'maj_le', t.maj_le,
            'maj_par', (select nom from suivi_profils where id = t.maj_par)) order by t.ordre)
          from suivi_bu_taches t where t.objectif_id = o.id), '[]'::jsonb)
      ) order by o.ordre) from suivi_bu_objectifs o where o.bu = p_bu), '[]'::jsonb)
  );
end $$;
revoke all on function public.suivi_bu_detail(text) from public, anon;
grant execute on function public.suivi_bu_detail(text) to authenticated;
