-- Améliorations V2 (notes du 21/12/2026)
--
-- 1. Tablette élevage (ouvriers)
--    * Une pesée se corrige le jour même (par son auteur ou le responsable de
--      l'élevage). Dès le lendemain, elle ne se modifie plus. Le premier poids
--      saisi est gardé (poids_saisi_kg) et l'heure de la correction est notée.
--    * Chaque ouvrier retrouve facilement ce qu'il a enregistré : liste du
--      jour ou des 30 derniers jours, avec « moi » marqué sur ses saisies.
-- 2. Vrais noms des étables et des enclos
--    * Chaque enclos a un nom (libelle) et une étable. Le responsable de
--      l'élevage les renomme dans le Registre. La tablette affiche ces noms
--      au lieu des codes.
-- 3. Production
--    * Saisie de la production réalisée par mois et par site (comme les
--      objectifs) : la quantité saisie devient le total du mois.
--
-- Ne crée ni ne supprime aucune donnée. Peut être relancé.

-- 1. Colonnes ------------------------------------------------------------------
alter table public.suivi_pesees add column if not exists poids_saisi_kg numeric(6,1);
alter table public.suivi_pesees add column if not exists modifiee_le timestamptz;
alter table public.suivi_lots add column if not exists etable text not null default '';

-- Nom à afficher d'un enclos : « Étable · Nom » (le nom seul s'il n'y a pas d'étable).
create or replace function public.suivi_nom_enclos(p_etable text, p_libelle text, p_code text)
returns text language sql immutable set search_path = public as $$
  select case
    when coalesce(btrim(p_etable), '') = '' then coalesce(nullif(btrim(p_libelle), ''), 'Enclos ' || p_code)
    else btrim(p_etable) || ' · ' || coalesce(nullif(btrim(p_libelle), ''), 'Enclos ' || p_code)
  end
$$;

-- 2. Garde des pesées : seule correction permise = le poids, le jour même ------
create or replace function public.suivi_pesees_garde() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_site uuid;
begin
  if tg_op = 'DELETE' then
    raise exception 'Une pesée enregistrée ne se supprime pas.';
  end if;
  if tg_op = 'UPDATE' then
    if new.id <> old.id or new.bovin_id <> old.bovin_id or new.site_id <> old.site_id
       or new.date_pesee <> old.date_pesee or new.auteur_id <> old.auteur_id
       or new.saisie_le <> old.saisie_le or new.recue_le <> old.recue_le then
      raise exception 'Seul le poids d''une pesée peut être corrigé.';
    end if;
    if old.date_pesee <> current_date or old.recue_le::date <> current_date then
      raise exception 'Une pesée ne se corrige que le jour même. Dès le lendemain, elle ne se modifie plus.';
    end if;
    new.poids_saisi_kg := coalesce(old.poids_saisi_kg, old.poids_kg);
    new.modifiee_le := now();
    return new;
  end if;
  select site_id into v_site from suivi_bovins where id = new.bovin_id;
  if v_site is null or v_site <> new.site_id then
    raise exception 'Ce bovin n''est pas rattaché à ce site.';
  end if;
  if new.date_pesee > current_date + 1 then
    raise exception 'La date de pesée ne peut pas être dans le futur.';
  end if;
  if new.date_pesee < current_date - 60 then
    raise exception 'La date de pesée a plus de 60 jours : vérifiez la saisie.';
  end if;
  if auth.uid() is not null then new.auteur_id := auth.uid(); end if;
  new.recue_le := now();
  new.poids_saisi_kg := null;
  new.modifiee_le := null;
  if new.saisie_le is null or new.saisie_le > now() + interval '5 minutes' then new.saisie_le := now(); end if;
  return new;
end $$;

-- Corrige le poids d'une pesée du jour (son auteur, ou le responsable de l'élevage / la DG).
create or replace function public.suivi_corriger_pesee(p_id uuid, p_poids numeric)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare r suivi_pesees%rowtype;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  select * into r from suivi_pesees where id = p_id for update;
  if r.id is null then raise exception 'Pesée introuvable.'; end if;
  if not (r.auteur_id = auth.uid() or suivi_gere_elevage()) then
    raise exception 'Seul l''auteur de la pesée ou le responsable de l''élevage peut la corriger.' using errcode = '42501';
  end if;
  if r.date_pesee <> current_date or r.recue_le::date <> current_date then
    raise exception 'Une pesée ne se corrige que le jour même. Dès le lendemain, elle ne se modifie plus.';
  end if;
  if p_poids is null or p_poids < 30 or p_poids > 1000 then
    raise exception 'Poids invalide : entre 30 et 1 000 kg.';
  end if;
  if round(p_poids, 1) = r.poids_kg then
    return jsonb_build_object('ok', true, 'statut', 'inchange', 'poids', r.poids_kg);
  end if;
  update suivi_pesees set poids_kg = round(p_poids, 1) where id = p_id;
  return jsonb_build_object('ok', true, 'statut', 'corrigee', 'poids', round(p_poids, 1));
end $$;

-- 3. Saisies d'un jour sur un site (tablette) --------------------------------
-- Interne : appelée par suivi_elevage_saisie et suivi_elevage_saisies_jour.
create or replace function public.suivi_saisies_du_jour(p_site uuid, p_jour date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_agg(x order by x->>'recue_le' desc) from (
    select jsonb_build_object('id', r.id, 'type', 'ration',
             'cible', coalesce(b.boucle, suivi_nom_enclos(l.etable, l.libelle, l.code)),
             'detail', a.nom || ' · ' || r.quantite_kg || ' kg', 'kg', r.quantite_kg,
             'par', nullif(r.donne_par, ''), 'auteur', pr.nom, 'moi', r.auteur_id = auth.uid(),
             'recue_le', r.recue_le, 'annulee', r.annulee_le is not null,
             'annulable', r.annulee_le is null and (r.auteur_id = auth.uid() or suivi_gere_elevage()),
             'modifiable', false) x
      from suivi_rations r
      join suivi_aliments a on a.id = r.aliment_id
      join suivi_profils pr on pr.id = r.auteur_id
      left join suivi_bovins b on b.id = r.bovin_id
      left join suivi_lots l on l.id = r.lot_id
     where r.site_id = p_site and r.date_ration = p_jour
    union all
    select jsonb_build_object('id', p.id, 'type', 'pesee', 'cible', b.boucle,
             'detail', p.poids_kg || ' kg'
               || case when p.modifiee_le is not null then ' (corrigé, saisi ' || p.poids_saisi_kg || ' kg)' else '' end,
             'poids', p.poids_kg, 'par', null, 'auteur', pr.nom, 'moi', p.auteur_id = auth.uid(),
             'recue_le', p.recue_le, 'annulee', false, 'annulable', false,
             'modifiable', p.date_pesee = current_date and p.recue_le::date = current_date
                           and (p.auteur_id = auth.uid() or suivi_gere_elevage()),
             'corrigee', p.modifiee_le is not null)
      from suivi_pesees p
      join suivi_bovins b on b.id = p.bovin_id
      join suivi_profils pr on pr.id = p.auteur_id
     where p.site_id = p_site and p.date_pesee = p_jour) t), '[]'::jsonb)
$$;

-- Saisies d'un jour passé (30 jours au plus) : « Ce que j'ai enregistré ».
create or replace function public.suivi_elevage_saisies_jour(p_site uuid, p_jour date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if p_site is null or not suivi_saisit_elevage(p_site) then
    raise exception 'Site non autorisé.' using errcode = '42501';
  end if;
  if p_jour is null or p_jour > current_date or p_jour < current_date - 30 then
    raise exception 'Choisissez un jour des 30 derniers jours.';
  end if;
  return jsonb_build_object('jour', p_jour, 'aujourdhui', current_date,
                            'saisies', suivi_saisies_du_jour(p_site, p_jour));
end $$;

-- Données de la tablette pour un site (gardées sur l'appareil hors connexion).
-- Changements : noms réels des enclos (étable · nom), et saisies du jour via
-- suivi_saisies_du_jour (moi, pesée modifiable).
create or replace function public.suivi_elevage_saisie(p_site uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_sites jsonb; v_site uuid := p_site;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom, 'tetes', x.n)
           order by x.n desc, s.nom), '[]'::jsonb)
    into v_sites
    from suivi_sites s
    cross join lateral (select count(*) n from suivi_bovins b where b.site_id = s.id and b.statut = 'present') x
    where suivi_saisit_elevage(s.id) and (x.n > 0 or s.code = 'FERME' or not suivi_gere_elevage());
  if jsonb_array_length(v_sites) = 0 then
    raise exception 'Vous n''avez pas accès à la saisie de l''élevage.' using errcode = '42501';
  end if;
  if v_site is null then v_site := (v_sites->0->>'id')::uuid; end if;
  if not suivi_saisit_elevage(v_site) then
    raise exception 'Site non autorisé.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sites', v_sites,
    'site', (select jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom) from suivi_sites s where s.id = v_site),
    'gestion', suivi_gere_elevage(),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom) order by a.ordre, a.nom)
                 from suivi_aliments a where a.actif), '[]'::jsonb),
    'ouvriers', coalesce((select jsonb_agg(o.nom order by o.nom) from suivi_ouvriers o where o.site_id = v_site and o.actif), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'libelle', l.libelle,
               'etable', l.etable, 'nom', suivi_nom_enclos(l.etable, l.libelle, l.code), 'tetes', x.n)
               order by l.etable, l.libelle, l.code)
             from suivi_lots l cross join lateral (
               select count(*) n from suivi_bovins b where b.lot_id = l.id and b.statut = 'present') x
             where l.site_id = v_site), '[]'::jsonb),
    'bovins', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'boucle', b.boucle, 'nom', b.nom, 'categorie', b.categorie,
              'lot', case when l.id is null then null else suivi_nom_enclos(l.etable, l.libelle, l.code) end,
              'lot_id', b.lot_id, 'dernier_poids', coalesce(dp.poids_kg, b.poids_entree_kg),
              'derniere_date', coalesce(dp.date_pesee, b.date_entree),
              'source', case when dp.id is null then 'entrée' else 'pesée' end) order by b.boucle)
             from suivi_bovins b
             left join suivi_lots l on l.id = b.lot_id
             left join lateral (select p.* from suivi_pesees p where p.bovin_id = b.id order by p.date_pesee desc, p.recue_le desc limit 1) dp on true
             where b.site_id = v_site and b.statut = 'present'), '[]'::jsonb),
    'aujourdhui', suivi_saisies_du_jour(v_site, current_date)
  );
end $$;

-- 4. Noms des étables et des enclos -------------------------------------------
create or replace function public.suivi_nommer_enclos(p_id uuid, p_etable text, p_nom text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_nom text := btrim(coalesce(p_nom, '')); v_etable text := btrim(coalesce(p_etable, ''));
begin
  if not suivi_gere_elevage() then
    raise exception 'Réservé au responsable de l''élevage et à la Direction générale.' using errcode = '42501';
  end if;
  if v_nom = '' then raise exception 'Indiquez le nom de l''enclos.'; end if;
  if length(v_nom) > 60 or length(v_etable) > 60 then raise exception 'Nom trop long (60 caractères au plus).'; end if;
  update suivi_lots set libelle = v_nom, etable = v_etable where id = p_id returning id into v_id;
  if v_id is null then raise exception 'Enclos introuvable.'; end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'nom', suivi_nom_enclos(v_etable, v_nom, ''));
end $$;

-- Registre (lecture) : ajoute l'étable et le nom affiché des enclos.
create or replace function public.suivi_registre(p_site uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_voit_elevage() then
    raise exception 'Réservé à la Direction générale, au Président et au responsable de l''élevage.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gestion', suivi_gere_elevage(),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'nom', s.nom,
               'tetes', (select count(*) from suivi_bovins b where b.site_id = s.id and b.statut = 'present')) order by s.nom)
             from suivi_sites s
             where s.code = 'FERME' or exists (select 1 from suivi_bovins b where b.site_id = s.id)
                or exists (select 1 from suivi_lots l where l.site_id = s.id)), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'site_id', l.site_id, 'code', l.code, 'libelle', l.libelle,
              'etable', l.etable, 'nom', suivi_nom_enclos(l.etable, l.libelle, l.code),
              'tetes', (select count(*) from suivi_bovins b where b.lot_id = l.id and b.statut = 'present'))
              order by l.etable, l.libelle, l.code)
             from suivi_lots l where p_site is null or l.site_id = p_site), '[]'::jsonb),
    'ouvriers', coalesce((select jsonb_agg(jsonb_build_object('site_id', o.site_id, 'nom', o.nom, 'actif', o.actif) order by o.nom)
             from suivi_ouvriers o where p_site is null or o.site_id = p_site), '[]'::jsonb),
    'aliments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom) order by a.ordre, a.nom)
             from suivi_aliments a where a.actif), '[]'::jsonb),
    'animaux', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'site_id', b.site_id, 'boucle', b.boucle, 'nom', b.nom,
              'categorie', b.categorie, 'race', b.race, 'sexe', b.sexe, 'date_naissance', b.date_naissance,
              'lot_id', b.lot_id, 'lot', case when l.id is null then null else suivi_nom_enclos(l.etable, l.libelle, l.code) end,
              'poids_entree', b.poids_entree_kg, 'date_entree', b.date_entree,
              'statut', b.statut, 'date_sortie', b.date_sortie, 'note', b.note,
              'dernier_poids', coalesce(dp.poids_kg, b.poids_entree_kg), 'derniere_date', coalesce(dp.date_pesee, b.date_entree))
              order by b.statut <> 'present', b.categorie, b.boucle)
             from suivi_bovins b left join suivi_lots l on l.id = b.lot_id
             left join lateral (select p.* from suivi_pesees p where p.bovin_id = b.id order by p.date_pesee desc, p.recue_le desc limit 1) dp on true
             where p_site is null or b.site_id = p_site), '[]'::jsonb)
  );
end $$;

-- Journal de la tablette (vue Kao) : noms réels des enclos.
create or replace function public.suivi_elevage_journal(p_jours integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_jours int := case when p_jours >= 365 then 365 when p_jours >= 90 then 90 else 30 end;
  v_du date := current_date - v_jours + 1;
begin
  if not suivi_voit_elevage() then
    raise exception 'Réservé à la Direction générale, au Président et au responsable de l''élevage.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'du', v_du, 'au', current_date, 'jours', v_jours,
    'saisies', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'date', r.date_ration, 'moment', r.moment,
        'enclos', coalesce(case when l.id is null then null else suivi_nom_enclos(l.etable, l.libelle, l.code) end,
                           case when lb.id is null then null else b.boucle || ' (' || suivi_nom_enclos(lb.etable, lb.libelle, lb.code) || ')' end,
                           b.boucle),
        'categories', coalesce((select jsonb_agg(distinct x.categorie) from suivi_bovins x where x.id = any (r.repartie_sur)), '[]'::jsonb),
        'aliment', a.nom, 'kg', r.quantite_kg, 'donne_par', r.donne_par,
        'saisi_par', coalesce(p.nom, '—'), 'saisie_le', r.saisie_le)
        order by r.date_ration desc, r.saisie_le desc)
      from suivi_rations r join suivi_aliments a on a.id = r.aliment_id
      left join suivi_lots l on l.id = r.lot_id
      left join suivi_bovins b on b.id = r.bovin_id
      left join suivi_lots lb on lb.id = b.lot_id
      left join suivi_profils p on p.id = r.auteur_id
      where r.annulee_le is null and r.date_ration between current_date - 29 and current_date), '[]'::jsonb),
    'conso', coalesce((select jsonb_agg(jsonb_build_object('jour', d.jour,
          'vache_laitiere', round(coalesce(t.vl, 0), 1), 'boeuf', round(coalesce(t.bo, 0), 1), 'veau', round(coalesce(t.ve, 0), 1),
          'total', round(coalesce(t.vl, 0) + coalesce(t.bo, 0) + coalesce(t.ve, 0), 1)) order by d.jour)
        from generate_series(v_du, current_date, interval '1 day') as d(jour)
        left join (select c.jour,
                 sum(c.kg) filter (where b.categorie = 'vache_laitiere') vl,
                 sum(c.kg) filter (where b.categorie = 'boeuf') bo,
                 sum(c.kg) filter (where b.categorie = 'veau') ve
          from suivi_conso_jours(v_du, current_date) c join suivi_bovins b on b.id = c.bovin_id
          group by c.jour) t on t.jour = d.jour::date), '[]'::jsonb)
  );
end $$;

-- 5. Production réalisée par mois et par site --------------------------------
-- p_mois : 12 valeurs. null = mois inchangé ; un nombre = total du mois (0 =
-- plus rien ce mois-là). Les saisies du mois sont annulées (gardées, pas
-- supprimées) et remplacées par une seule saisie « Total du mois ». Les mois
-- futurs sont refusés. Même droit que les objectifs par site.
create or replace function public.suivi_fixer_production_mois(
  p_produit text, p_annee integer, p_site uuid, p_mois numeric[])
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_source text;
  i int;
  v_q numeric;
  v_debut date;
  v_fin date;
  v_actuel numeric;
  v_modifies int := 0;
begin
  if not suivi_fixe_objectifs() then
    raise exception 'Seuls la Direction générale et le responsable production saisissent la production par mois.' using errcode = '42501';
  end if;
  select source into v_source from suivi_produits where id = p_produit and actif;
  if v_source is null then raise exception 'Produit inconnu.'; end if;
  if v_source <> 'saisie' then
    raise exception 'Ce produit est compté automatiquement depuis le registre élevage.';
  end if;
  if p_annee is null or p_annee not between 2020 and 2100 then raise exception 'Année invalide.'; end if;
  if p_site is null or not exists (select 1 from suivi_sites where id = p_site) then raise exception 'Site inconnu.'; end if;
  if p_mois is null or coalesce(array_length(p_mois, 1), 0) <> 12 then
    raise exception 'Il faut les 12 mois.';
  end if;
  for i in 1..12 loop
    v_q := p_mois[i];
    continue when v_q is null;
    if v_q < 0 or v_q > 10000000 then raise exception 'Quantité invalide (%).', i; end if;
    v_debut := make_date(p_annee, i, 1);
    v_fin := (v_debut + interval '1 month' - interval '1 day')::date;
    if v_debut > current_date then
      raise exception 'Le mois % n''a pas encore commencé.', i;
    end if;
    select coalesce(sum(quantite), 0) into v_actuel from suivi_production
     where produit_id = p_produit and site_id = p_site and annulee_le is null
       and date_prod between v_debut and v_fin;
    continue when v_actuel = round(v_q, 2);
    update suivi_production set annulee_le = now(), annulee_par = auth.uid()
     where produit_id = p_produit and site_id = p_site and annulee_le is null
       and date_prod between v_debut and v_fin;
    if v_q > 0 then
      insert into suivi_production (id, produit_id, site_id, date_prod, quantite, note, auteur_id)
      values (gen_random_uuid(), p_produit, p_site, least(v_fin, current_date), round(v_q, 2), 'Total du mois', auth.uid());
    end if;
    v_modifies := v_modifies + 1;
  end loop;
  return jsonb_build_object('ok', true, 'modifies', v_modifies);
end $$;

-- 6. Droits -------------------------------------------------------------------
revoke all on function public.suivi_saisies_du_jour(uuid, date) from public, anon, authenticated;
revoke all on function public.suivi_nom_enclos(text, text, text) from public, anon;
grant execute on function public.suivi_nom_enclos(text, text, text) to authenticated;
revoke all on function public.suivi_corriger_pesee(uuid, numeric), public.suivi_elevage_saisies_jour(uuid, date),
  public.suivi_elevage_saisie(uuid), public.suivi_nommer_enclos(uuid, text, text), public.suivi_registre(uuid),
  public.suivi_elevage_journal(integer), public.suivi_fixer_production_mois(text, integer, uuid, numeric[])
  from public, anon;
grant execute on function public.suivi_corriger_pesee(uuid, numeric), public.suivi_elevage_saisies_jour(uuid, date),
  public.suivi_elevage_saisie(uuid), public.suivi_nommer_enclos(uuid, text, text), public.suivi_registre(uuid),
  public.suivi_elevage_journal(integer), public.suivi_fixer_production_mois(text, integer, uuid, numeric[])
  to authenticated;
