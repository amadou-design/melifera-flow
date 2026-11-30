-- Rôle « Président » : vue d'ensemble de toutes les activités, en lecture seule.
-- Seul dans son fichier : une nouvelle valeur d'énumération doit être validée
-- avant d'être utilisée (les fonctions de la migration suivante la comparent
-- en texte pour rester valides même si les deux fichiers passent ensemble).
alter type public.suivi_role add value if not exists 'president';
