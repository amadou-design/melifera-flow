create or replace function public.suivi_voit_profil(p_profil uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_profil = auth.uid()
    or public.suivi_a_role('dg'::suivi_role)
    or exists (select 1 from suivi_affectations a join suivi_affectations b on b.site_id = a.site_id
               where a.user_id = auth.uid() and b.user_id = p_profil)
    or exists (select 1 from suivi_chantiers c where c.directeur_id = p_profil and public.suivi_voit_chantier(c.id))
    or exists (select 1 from suivi_points x where x.auteur_id = p_profil and public.suivi_voit_chantier(x.chantier_id))
    or exists (select 1 from suivi_journal j where j.auteur_id = p_profil and public.suivi_voit_chantier(j.chantier_id))
    or exists (select 1 from suivi_blocages k where p_profil in (k.signale_par, k.decide_par, k.leve_par) and public.suivi_voit_chantier(k.chantier_id))
    or exists (select 1 from suivi_pesees s where s.auteur_id = p_profil and public.suivi_voit_bovin(s.bovin_id))
$$;
revoke execute on function public.suivi_voit_profil(uuid) from public, anon;
grant execute on function public.suivi_voit_profil(uuid) to authenticated, service_role;
drop policy if exists suivi_profils_lecture on public.suivi_profils;
create policy suivi_profils_lecture on public.suivi_profils for select to authenticated
  using (public.suivi_voit_profil(id));