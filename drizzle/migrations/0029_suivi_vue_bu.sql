-- Vue d'ensemble des BU (unités d'activité) : accueil d'Isseu Cissé (CEO) et
-- d'Omar Cissé (Président), et d'eux seuls. Chaque BU est reliée au compte de
-- son responsable (par sa fiche prévue dans suivi_invitations) :
--   Production (embouche et agriculture) -> Maodo Wandianga
--   Immobilier (travaux)                 -> Bertrand Molière
--   Valorisation et dev (viande)         -> Gora Faye
--   MFlow (finance)                      -> Amadou Cissé
-- Réexécutable.

-- 1. Amadou Cissé, responsable MFlow : fiche prévue (le compte se relie à la
--    1re connexion, comme pour les autres personnes ; aucun e-mail envoyé).
insert into public.suivi_invitations (id, nom, fonction, roles, activites)
values ('amadou-cisse', 'Amadou Cissé', 'Responsable MFlow (finance)', array['directeur'], '{}')
on conflict (id) do nothing;

-- 2. Les BU --------------------------------------------------------------
create table if not exists public.suivi_bu (
  id text primary key,
  nom text not null,
  description text not null default '',
  responsable text references public.suivi_invitations(id) on update cascade on delete set null,
  ordre int not null default 0
);
grant all on public.suivi_bu to service_role;
alter table public.suivi_bu enable row level security;
revoke all on public.suivi_bu from anon, authenticated;

insert into public.suivi_bu (id, nom, description, responsable, ordre) values
  ('production', 'Production', 'Embouche et agriculture : objectifs, récoltes, bovins et lait.', 'maodo-wandianga', 1),
  ('immobilier', 'Immobilier', 'Tous les travaux gérés par Bertrand Molière.', 'bertrand-moliere', 2),
  ('valorisation', 'Valorisation et dev',
   'Valorisation de la viande : égorgement, dépeçage, ressuyage, maturation, vente en boucherie et mise en barquettes.',
   'gora-faye', 3),
  ('mflow', 'MFlow', 'Finance du groupe.', 'amadou-cisse', 4)
on conflict (id) do update set nom = excluded.nom, description = excluded.description,
  responsable = excluded.responsable, ordre = excluded.ordre;

-- 3. Droit : CEO (dg) ou Président uniquement -----------------------------
create or replace function public.suivi_voit_bu()
returns boolean language sql stable security definer set search_path = public as $$
  select suivi_a_role('dg') or suivi_est_president()
$$;
revoke all on function public.suivi_voit_bu() from public, anon;
grant execute on function public.suivi_voit_bu() to authenticated;

-- 4. Lecture : les BU avec leur responsable et son compte ------------------
create or replace function public.suivi_vue_bu()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_voit_bu() then
    raise exception 'Réservé à la CEO et au Président.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', b.id, 'nom', b.nom, 'description', b.description,
        'responsable', case when i.id is null then null else jsonb_build_object(
          'id', i.id, 'nom', coalesce(p.nom, i.nom), 'fonction', coalesce(p.fonction, i.fonction),
          'user_id', i.user_id, 'compte_actif', p.id is not null) end
      ) order by b.ordre, b.nom)
    from suivi_bu b
    left join suivi_invitations i on i.id = b.responsable
    left join suivi_profils p on p.id = i.user_id), '[]'::jsonb);
end $$;
revoke all on function public.suivi_vue_bu() from public, anon;
grant execute on function public.suivi_vue_bu() to authenticated;
