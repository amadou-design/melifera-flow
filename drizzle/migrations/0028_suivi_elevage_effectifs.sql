-- Bovins présents en ce moment, par catégorie (veaux, bœufs d'engraissement,
-- vaches laitières) et par site : un comptage léger, relu toutes les 30 s par
-- l'écran Élevage d'Isseu, d'Omar et de Kao. Lecture seule, aucune donnée modifiée.
create or replace function public.suivi_elevage_effectifs()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_voit_elevage() then
    raise exception 'Réservé à la Direction générale, au Président et au responsable de l''élevage.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'a', now(),
    'categories', coalesce((select jsonb_object_agg(c.categorie, c.n)
        from (select categorie, count(*) n from suivi_bovins where statut = 'present' group by categorie) c), '{}'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nom', s.nom, 'categories', x.cats, 'total', x.total) order by x.total desc, s.nom)
        from suivi_sites s
        join lateral (select jsonb_object_agg(categorie, n) cats, sum(n)::int total
                        from (select categorie, count(*) n from suivi_bovins b
                               where b.site_id = s.id and b.statut = 'present' group by categorie) y) x on x.total > 0), '[]'::jsonb)
  );
end $$;

revoke all on function public.suivi_elevage_effectifs() from public, anon;
grant execute on function public.suivi_elevage_effectifs() to authenticated;
