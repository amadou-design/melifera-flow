-- Photo du bovin à la pesée (facultative) : prise avec l'appareil ou choisie
-- dans la photothèque de la tablette. Image JPEG réduite par l'application
-- (≈ 1000 px, 60 à 150 Ko), gardée à côté de la pesée, visible sur la fiche
-- de l'animal. Une photo par pesée (la remplacer écrase la précédente).
create table if not exists public.suivi_pesee_photos (
  pesee_id uuid primary key references public.suivi_pesees(id) on delete cascade,
  bovin_id uuid not null references public.suivi_bovins(id),
  image text not null check (image like 'data:image/jpeg;base64,%' and length(image) <= 700000),
  auteur_id uuid not null references public.suivi_profils(id),
  ajoutee_le timestamptz not null default now()
);
create index if not exists suivi_pesee_photos_bovin_idx on public.suivi_pesee_photos (bovin_id, ajoutee_le desc);
alter table public.suivi_pesee_photos enable row level security;
-- Aucun accès direct : lecture et écriture par les fonctions ci-dessous.
revoke all on public.suivi_pesee_photos from anon, authenticated;

-- Joint la photo à une pesée : l'auteur de la pesée, le jour même ou dans
-- les 3 jours (envoi différé hors connexion), ou le responsable de l'élevage.
create or replace function public.suivi_joindre_photo_pesee(p_pesee uuid, p_image text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare p suivi_pesees%rowtype;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  select * into p from suivi_pesees where id = p_pesee;
  if p.id is null then raise exception 'Pesée introuvable.'; end if;
  if not (suivi_gere_elevage()
          or (p.auteur_id = auth.uid() and p.recue_le > now() - interval '3 days')) then
    raise exception 'Seul l''auteur de la pesée ou le responsable de l''élevage ajoute la photo.' using errcode = '42501';
  end if;
  if p_image is null or p_image not like 'data:image/jpeg;base64,%' then
    raise exception 'Photo illisible : reprenez la photo.';
  end if;
  if length(p_image) > 700000 then raise exception 'Photo trop lourde.'; end if;
  insert into suivi_pesee_photos (pesee_id, bovin_id, image, auteur_id)
  values (p.id, p.bovin_id, p_image, auth.uid())
  on conflict (pesee_id) do update set image = excluded.image, auteur_id = excluded.auteur_id, ajoutee_le = now();
  return jsonb_build_object('ok', true);
end $$;

-- Photos d'un bovin (les plus récentes d'abord), pour sa fiche.
create or replace function public.suivi_photos_bovin(p_bovin uuid, p_limite int default 12)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not suivi_voit_elevage() then
    raise exception 'Réservé à la Direction générale, au Président et au responsable de l''élevage.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('pesee_id', x.pesee_id, 'date', x.date_pesee, 'poids', x.poids_kg,
                                        'image', x.image, 'ajoutee_le', x.ajoutee_le) order by x.date_pesee desc, x.ajoutee_le desc)
      from (select f.pesee_id, f.image, f.ajoutee_le, p.date_pesee, p.poids_kg
              from suivi_pesee_photos f join suivi_pesees p on p.id = f.pesee_id
             where f.bovin_id = p_bovin
             order by p.date_pesee desc, f.ajoutee_le desc
             limit greatest(1, least(coalesce(p_limite, 12), 48))) x), '[]'::jsonb);
end $$;

revoke all on function public.suivi_joindre_photo_pesee(uuid, text), public.suivi_photos_bovin(uuid, int) from public, anon;
grant execute on function public.suivi_joindre_photo_pesee(uuid, text), public.suivi_photos_bovin(uuid, int) to authenticated;
