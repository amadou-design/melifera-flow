ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0;
CREATE OR REPLACE FUNCTION public.guard_request_procedure() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE previous_audit jsonb; new_audit jsonb; required jsonb; v jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'brouillon' THEN RAISE EXCEPTION 'Une requête soumise doit être annulée, jamais supprimée.'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.revision := OLD.revision + 1;
    IF OLD.status <> 'brouillon' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Suppression réservée aux brouillons.'; END IF;
    previous_audit := COALESCE(OLD.data->'audit', '[]'::jsonb);
    new_audit := COALESCE(NEW.data->'audit', '[]'::jsonb);
    IF jsonb_array_length(new_audit) < jsonb_array_length(previous_audit) OR EXISTS (SELECT 1 FROM jsonb_array_elements(previous_audit) WITH ORDINALITY a(value,n) WHERE new_audit->((a.n - 1)::integer) IS DISTINCT FROM a.value) THEN RAISE EXCEPTION 'Le journal existant est immuable.'; END IF;
    IF OLD.data->>'cancelledAt' IS NOT NULL AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.data->>'cancelledAt' IS DISTINCT FROM OLD.data->>'cancelledAt') THEN RAISE EXCEPTION 'Une requête annulée ne peut pas être réactivée.'; END IF;
  END IF;
  IF NEW.data->>'cancelledAt' IS NOT NULL AND COALESCE(btrim(NEW.data->>'cancelMotif'),'') = '' THEN RAISE EXCEPTION 'Motif d’annulation obligatoire.'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('complements_demandes','rejetee_ajournee','action_corrective','reserves_a_lever') AND COALESCE(btrim(NEW.data->>'decisionMotif'), btrim(NEW.data->>'cancelMotif'), '') = '' THEN RAISE EXCEPTION 'Un motif est obligatoire pour cette décision.'; END IF;
  IF NEW.data#>>'{finance,avis}' IN ('defavorable','favorable_conditions') AND COALESCE(btrim(NEW.data#>>'{finance,commentaire}'),'') = '' THEN RAISE EXCEPTION 'Commentaire financier obligatoire.'; END IF;
  IF NEW.data->>'procedureVersion' = '2' AND (TG_OP = 'INSERT' OR NEW.data->>'paidAt' IS DISTINCT FROM OLD.data->>'paidAt' OR NEW.status IN ('autorisee','paiement_traitement','avance_traitement')) AND (NEW.data->>'paidAt' IS NOT NULL OR NEW.status IN ('autorisee','paiement_traitement','avance_traitement')) THEN
    IF NEW.validation_administrative <> 'validee' OR NEW.data#>>'{finance,avis}' NOT IN ('favorable','favorable_conditions') OR NEW.data#>>'{finance,avis}' IS NULL THEN RAISE EXCEPTION 'Validation administrative et avis Finance favorables obligatoires.'; END IF;
    FOREACH v IN ARRAY ARRAY[to_jsonb('budgetDisponible'::text),to_jsonb('conformiteActivite'::text),to_jsonb('absenceDoublon'::text),to_jsonb('coherencePrix'::text),to_jsonb('engagementsPris'::text)] LOOP
      IF COALESCE(NEW.data->'finance'->>(v#>>'{}'),'false') <> 'true' THEN RAISE EXCEPTION 'Les cinq contrôles Finance doivent être finalisés.'; END IF;
    END LOOP;
    required := COALESCE(NEW.data->'requiredValidators','[]'::jsonb);
    IF jsonb_array_length(required) = 0 THEN RAISE EXCEPTION 'Les autorités requises sont manquantes.'; END IF;
    FOR v IN SELECT value FROM jsonb_array_elements(required) LOOP
      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(NEW.data->'approvals','[]'::jsonb)) a WHERE a->>'authority' = v#>>'{}' AND a->>'decision' = 'approuvee' AND (a->>'authority' = 'BU' OR a->>'userId' IS DISTINCT FROM NEW.requester_id)) THEN RAISE EXCEPTION 'Autorisations obligatoires incomplètes.'; END IF;
    END LOOP;
  END IF;
  IF NEW.status = 'cloturee' AND (TG_OP = 'INSERT' OR OLD.status <> 'cloturee') AND COALESCE(btrim(NEW.data->>'closureJustification'),'') = '' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(NEW.data->'documents','[]'::jsonb)) d WHERE d->>'category' = 'reception' AND COALESCE(d->>'dataUrl','') <> '') THEN RAISE EXCEPTION 'Une preuve de réception ou une justification est obligatoire.'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER requests_guard_procedure BEFORE INSERT OR UPDATE OR DELETE ON public.requests FOR EACH ROW EXECUTE FUNCTION public.guard_request_procedure();