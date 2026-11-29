ALTER PUBLICATION supabase_realtime ADD TABLE public.app_settings;
CREATE SEQUENCE public.request_reference_number;
GRANT USAGE ON SEQUENCE public.request_reference_number TO anon, authenticated, service_role;
SELECT setval('public.request_reference_number', GREATEST(COALESCE((SELECT max((regexp_match(reference, '^REQ-[0-9]{4}-([0-9]+)$'))[1]::bigint) FROM public.requests), 0), 1), EXISTS(SELECT 1 FROM public.requests));
CREATE OR REPLACE FUNCTION public.allocate_request_reference() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE num bigint;
BEGIN
  num := nextval('public.request_reference_number');
  NEW.reference := 'REQ-' || to_char(current_date, 'YYYY') || '-' || lpad(num::text, greatest(3, length(num::text)), '0');
  NEW.data := jsonb_set(NEW.data, '{reference}', to_jsonb(NEW.reference));
  RETURN NEW;
END; $$;
CREATE TRIGGER requests_allocate_reference BEFORE INSERT ON public.requests FOR EACH ROW EXECUTE FUNCTION public.allocate_request_reference();