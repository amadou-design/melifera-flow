CREATE TABLE public.suivi_resultats_mensuels (
  activite text NOT NULL,
  mois date NOT NULL,
  abattus integer,
  ventes_viande numeric,
  ventes_abats numeric,
  stock_valorise numeric,
  chiffre_affaires numeric,
  achats_bovins numeric,
  charges_boeufs numeric,
  couts_directs numeric,
  marge_brute numeric,
  note text NOT NULL DEFAULT '',
  PRIMARY KEY (activite, mois)
);
GRANT SELECT ON public.suivi_resultats_mensuels TO authenticated;
GRANT ALL ON public.suivi_resultats_mensuels TO service_role;
ALTER TABLE public.suivi_resultats_mensuels ENABLE ROW LEVEL SECURITY;
CREATE POLICY suivi_resultats_lecture ON public.suivi_resultats_mensuels FOR SELECT TO authenticated
  USING (public.suivi_a_role('dg'::public.suivi_role) OR public.suivi_a_role('president'::public.suivi_role));

INSERT INTO public.suivi_resultats_mensuels (activite,mois,abattus,ventes_viande,ventes_abats,stock_valorise,chiffre_affaires,achats_bovins,charges_boeufs,couts_directs,marge_brute,note) VALUES
('embouche','2026-01-01',7,4168244,377000,0,4545244,3325630,1632400,4958030,-412786,''),
('embouche','2026-02-01',20,12994281.17,1493000,0,14487281.17,11474315,7107131,18581446,-4094164.83,''),
('embouche','2026-03-01',16,8270571.93,935400,0,9205971.93,6652745,6524241,13176986,-3971014.07,''),
('embouche','2026-04-01',10,6426688,709800,0,7136488,4899499,5144264.5,10043763.5,-2907275.5,''),
('embouche','2026-05-01',10,5214322,NULL,0,NULL,5314285.71,1191858.29,6506144,NULL,'Chiffre d''affaires de mai en erreur dans le fichier source : marge non calculée.'),
('embouche','2026-06-01',20,13292399.13,1438900,0,14731299.13,10628571.43,3898914.57,14527486,203813.13,''),
('embouche','2026-07-01',25,14297782,1799900,0,16097682,12995000,3028676.86,16023676.86,74005.14,''),
('embouche','2026-08-01',4,2026335,276400,0,2302735,2072857.14,619926.29,2692783.43,-390048.43,''),
('embouche','2026-09-01',0,0,0,0,0,1653249,140917,1794166,-1794166,'3 bœufs du lot 12 morts début septembre : coûts sans recette.'),
('embouche','2026-10-01',32,12469782,2558600,10110289,25138671,18877536,3696038,22573574,2565097,'Chiffre d''affaires avec stock de fin de mois valorisé (10,1 M).');

CREATE OR REPLACE FUNCTION public.suivi_resultats(p_activite text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.mois), '[]'::jsonb)
  FROM public.suivi_resultats_mensuels r WHERE r.activite = p_activite;
$$;
REVOKE EXECUTE ON FUNCTION public.suivi_resultats(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.suivi_resultats(text) TO authenticated;