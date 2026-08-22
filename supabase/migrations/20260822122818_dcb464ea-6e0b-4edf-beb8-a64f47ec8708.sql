CREATE TABLE public.requests (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  requester_id TEXT,
  requester_name TEXT NOT NULL,
  business_unit_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'soumise',
  validation_administrative TEXT NOT NULL DEFAULT 'en_attente',
  validated_by TEXT,
  validated_at TIMESTAMP WITH TIME ZONE,
  owner_id TEXT,
  deleted_at TIMESTAMP WITH TIME ZONE,
  deleted_by TEXT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX requests_validation_idx ON public.requests (validation_administrative) WHERE deleted_at IS NULL;
CREATE INDEX requests_created_idx ON public.requests (created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.requests TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.requests TO anon;
GRANT ALL ON public.requests TO service_role;

ALTER TABLE public.requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Mode test - lecture des requetes" ON public.requests FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Mode test - creation des requetes" ON public.requests FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Mode test - mise a jour des requetes" ON public.requests FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER requests_set_updated_at BEFORE UPDATE ON public.requests
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.requests REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.requests;