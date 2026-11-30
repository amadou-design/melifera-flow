drop policy if exists suivi_aliments_lecture on public.suivi_aliments;
create policy suivi_aliments_lecture on public.suivi_aliments for select to authenticated
  using (exists (select 1 from public.suivi_profils p where p.id = (select auth.uid())));