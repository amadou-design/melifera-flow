DROP POLICY IF EXISTS suivi_activites_lecture ON public.suivi_activites;
CREATE POLICY suivi_activites_lecture ON public.suivi_activites
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.suivi_profils p WHERE p.id = (SELECT auth.uid())));