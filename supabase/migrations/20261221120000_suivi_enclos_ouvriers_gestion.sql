-- Kao (responsable de l'élevage) et la DG gèrent les enclos et les personnes
-- qui servent l'aliment (« Donné par ») :
--   * supprimer un enclos vide (sans animal présent). S'il a un historique
--     (distributions, animaux sortis), il est retiré des listes mais gardé
--     pour l'historique ; sinon il est effacé ;
--   * renommer une personne qui sert (son nom passé reste tel quel sur les
--     anciennes distributions) ;
--   * supprimer une personne qui sert de la liste.
-- Ne crée ni ne supprime aucune donnée à l'installation. Peut être relancé.

alter table public.suivi_lots add column if not exists supprime_le timestamptz;

-- Supprime un enclos. Refusé s'il reste des animaux présents dedans.
create or replace function public.suivi_supprimer_enclos(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare l suivi_lots%rowtype; v_presents int; v_histo boolean;
begin
  if not suivi_gere_elevage() then
    raise exception 'Réservé au responsable de l''élevage et à la Direction générale.' using errcode = '42501';
  end if;
  select * into l from suivi_lots where id = p_id and supprime_le is null for update;
  if l.id is null then raise exception 'Enclos introuvable.'; end if;
  select count(*) into v_presents from suivi_bovins where lot_id = p_id and statut = 'present';
  if v_presents > 0 then
    raise exception 'Cet enclos contient encore % animal(aux). Changez-les d''enclos dans le registre avant de le supprimer.', v_presents;
  end if;
  v_histo := exists (select 1 from suivi_rations where lot_id = p_id)
          or exists (select 1 from suivi_bovins where lot_id = p_id);
  if v_histo then
    -- Gardé pour l'historique ; son code est libéré pour un nouvel enclos.
    update suivi_lots
       set supprime_le = now(), code = left(code, 40) || '~' || left(replace(id::text, '-', ''), 8)
     where id = p_id;
    return jsonb_build_object('ok', true, 'statut', 'retire');
  end if;
  delete from suivi_lots where id = p_id;
  return jsonb_build_object('ok', true, 'statut', 'supprime');
end $$;

-- Renomme une personne qui sert l'aliment sur un site.
create or replace function public.suivi_renommer_ouvrier(p_site uuid, p_ancien text, p_nouveau text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_nouveau text := btrim(coalesce(p_nouveau, ''));
begin
  if not suivi_gere_elevage() then
    raise exception 'Réservé au responsable de l''élevage et à la Direction générale.' using errcode = '42501';
  end if;
  if v_nouveau = '' then raise exception 'Indiquez le nouveau nom.'; end if;
  if length(v_nouveau) > 60 then raise exception 'Nom trop long (60 caractères au plus).'; end if;
  if exists (select 1 from suivi_ouvriers where site_id = p_site and nom = v_nouveau and nom <> btrim(coalesce(p_ancien, ''))) then
    raise exception '« % » est déjà dans la liste.', v_nouveau;
  end if;
  update suivi_ouvriers set nom = v_nouveau
   where site_id = p_site and nom = btrim(coalesce(p_ancien, '')) returning id into v_id;
  if v_id is null then raise exception 'Personne introuvable.'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Retire définitivement une personne de la liste (les anciennes distributions gardent son nom).
create or replace function public.suivi_supprimer_ouvrier(p_site uuid, p_nom text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  if not suivi_gere_elevage() then
    raise exception 'Réservé au responsable de l''élevage et à la Direction générale.' using errcode = '42501';
  end if;
  delete from suivi_ouvriers where site_id = p_site and nom = btrim(coalesce(p_nom, '')) returning id into v_id;
  if v_id is null then raise exception 'Personne introuvable.'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Un enclos retiré ne peut plus être renommé ni recevoir d'animal.
create or replace function public.suivi_lots_retires_garde() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.lot_id is not null and exists (select 1 from suivi_lots where id = new.lot_id and supprime_le is not null) then
    raise exception 'Cet enclos a été supprimé.';
  end if;
  return new;
end $$;
drop trigger if exists suivi_bovins_enclos_retire on public.suivi_bovins;
create trigger suivi_bovins_enclos_retire before insert or update of lot_id on public.suivi_bovins
  for each row execute function public.suivi_lots_retires_garde();
drop trigger if exists suivi_rations_enclos_retire on public.suivi_rations;
create trigger suivi_rations_enclos_retire before insert on public.suivi_rations
  for each row execute function public.suivi_lots_retires_garde();

-- Listes : la tablette et le registre ne montrent plus les enclos retirés.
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
             where l.site_id = v_site and l.supprime_le is null), '[]'::jsonb),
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
                or exists (select 1 from suivi_lots l where l.site_id = s.id and l.supprime_le is null)), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'site_id', l.site_id, 'code', l.code, 'libelle', l.libelle,
              'etable', l.etable, 'nom', suivi_nom_enclos(l.etable, l.libelle, l.code),
              'tetes', (select count(*) from suivi_bovins b where b.lot_id = l.id and b.statut = 'present'))
              order by l.etable, l.libelle, l.code)
             from suivi_lots l where (p_site is null or l.site_id = p_site) and l.supprime_le is null), '[]'::jsonb),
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

revoke all on function public.suivi_supprimer_enclos(uuid), public.suivi_renommer_ouvrier(uuid, text, text),
  public.suivi_supprimer_ouvrier(uuid, text), public.suivi_elevage_saisie(uuid), public.suivi_registre(uuid)
  from public, anon;
grant execute on function public.suivi_supprimer_enclos(uuid), public.suivi_renommer_ouvrier(uuid, text, text),
  public.suivi_supprimer_ouvrier(uuid, text), public.suivi_elevage_saisie(uuid), public.suivi_registre(uuid)
  to authenticated;
