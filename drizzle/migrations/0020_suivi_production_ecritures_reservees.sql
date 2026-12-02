revoke all on public.suivi_produits, public.suivi_objectifs, public.suivi_production from anon;
revoke insert, update, delete, truncate, references, trigger on public.suivi_produits, public.suivi_objectifs, public.suivi_production from authenticated;
grant select on public.suivi_produits, public.suivi_objectifs, public.suivi_production to authenticated;
grant all on public.suivi_produits, public.suivi_objectifs, public.suivi_production to service_role;