CREATE OR REPLACE FUNCTION public.suivi_elevage_journal(p_jours integer DEFAULT 30)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
        'enclos', coalesce(l.code, lb.code, b.boucle),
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
end $function$;

REVOKE ALL ON FUNCTION public.suivi_elevage_journal(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.suivi_elevage_journal(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.suivi_pesees_sans_vache()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
begin
  if exists (select 1 from suivi_bovins where id = new.bovin_id and categorie = 'vache_laitiere') then
    raise exception 'Les vaches laitières ne sont pas pesées. Pesez seulement les veaux et les bœufs d''engraissement.';
  end if;
  return new;
end $function$;

DROP TRIGGER IF EXISTS suivi_pesees_sans_vache ON public.suivi_pesees;
CREATE TRIGGER suivi_pesees_sans_vache BEFORE INSERT ON public.suivi_pesees
  FOR EACH ROW EXECUTE FUNCTION public.suivi_pesees_sans_vache();