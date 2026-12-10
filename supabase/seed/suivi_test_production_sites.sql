-- =====================================================================
-- DONNÉES TEST — Production par site (à coller APRÈS la migration
-- « sites de production »). Tout est marqué « [TEST] » (note des objectifs
-- et des saisies) sur les sites réels du fichier de référence.
-- Réexécutable. Suppression : supprimer_donnees_test_production_sites.sql.
-- Refusé si des objectifs réels existent déjà pour l'année en cours.
-- =====================================================================
do $$
declare
  an int := extract(year from current_date)::int;
  auteur uuid := (select r.user_id from public.suivi_roles r where r.role = 'dg' order by r.user_id limit 1);
  p record;
  m int;
  d date;
  nb int;
  v_site uuid;
begin
  if auteur is null then raise exception 'Il faut un compte DG.'; end if;
  delete from public.suivi_production where note like '[TEST]%';
  delete from public.suivi_objectifs where note = '[TEST]';
  if exists (select 1 from public.suivi_objectifs where annee = an and site_id is not null) then
    raise exception 'Des objectifs réels existent déjà pour %, données TEST non créées.', an;
  end if;
  -- site, produit, quantité à produire, réalisé de l'année à date, mois de récolte (null = toute l'année)
  for p in
    select * from (values
      ('Podor', 'mais', 640, 520, array[10, 11]),
      ('Diacksao 1', 'sorgho', 60, 50, null::int[]),
      ('Djolofira', 'sorgho', 810, 800, null),
      ('Ngazobil', 'sorgho', 1110, 700, null),
      ('Kayar', 'citron', 200, 150, null),
      ('Diacksao 2', 'citron', 60, 55, null),
      ('Kayar', 'coco', 20000, 12000, null),
      ('Diacksao 2', 'maralfalfa', 300, 290, null),
      ('Sandiara', 'lait', 36000, 33000, null)
    ) as t(site, produit, annuel, realise, recolte)
  loop
    select id into v_site from public.suivi_sites where nom = p.site;
    if v_site is null then raise exception 'Site % introuvable : appliquez d''abord la migration.', p.site; end if;
    insert into public.suivi_objectifs (produit_id, annee, site_id, quantite, note, maj_par)
    values (p.produit, an, v_site, p.annuel, '[TEST]', auteur);
    if p.recolte is not null then
      for m in 1..12 loop
        insert into public.suivi_objectifs (produit_id, annee, trimestre, mois, site_id, quantite, note, maj_par)
        values (p.produit, an, (m - 1) / 3 + 1, m, v_site,
                case when m = any (p.recolte) then p.annuel / array_length(p.recolte, 1) else 0 end, '[TEST]', auteur);
      end loop;
    end if;
    -- Réalisé : réparti sur les mois écoulés (ou les mois de récolte), le 5 du mois.
    nb := 0;
    for m in 1..12 loop
      d := make_date(an, m, 5);
      if d <= current_date and (p.recolte is null or m = any (p.recolte)) then nb := nb + 1; end if;
    end loop;
    for m in 1..12 loop
      d := make_date(an, m, 5);
      if d <= current_date and (p.recolte is null or m = any (p.recolte)) then
        insert into public.suivi_production (id, produit_id, site_id, date_prod, quantite, note, auteur_id)
        values (gen_random_uuid(), p.produit, v_site, d, round(p.realise::numeric / nb, 1), '[TEST] récolte', auteur);
      end if;
    end loop;
  end loop;
end $$;

select s.nom as site, o.produit_id as produit, o.quantite as objectif_annee,
       (select coalesce(sum(quantite), 0) from public.suivi_production x
         where x.site_id = s.id and x.produit_id = o.produit_id and x.note like '[TEST]%') as realise
  from public.suivi_objectifs o join public.suivi_sites s on s.id = o.site_id
 where o.note = '[TEST]' and o.mois is null order by s.ordre, o.produit_id;
