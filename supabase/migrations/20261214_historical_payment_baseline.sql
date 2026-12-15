-- Historical paid is an operational recognition, not verified payment evidence.
ALTER TABLE public.tbs_payment_certifications DROP CONSTRAINT IF EXISTS tbs_payment_certifications_verification_status_check;
ALTER TABLE public.tbs_payment_certifications ADD CONSTRAINT tbs_payment_certifications_verification_status_check CHECK (verification_status IN ('PENDING','VERIFIED','NEEDS_CORRECTION','HISTORICAL_PAID'));
ALTER TABLE public.tbs_payment_certifications DROP CONSTRAINT IF EXISTS tbs_payment_certifications_historical_check;
ALTER TABLE public.tbs_payment_certifications ADD CONSTRAINT tbs_payment_certifications_historical_check CHECK (verification_status <> 'HISTORICAL_PAID' OR (confirmed_paid_date IS NULL AND tax_period IS NULL AND verified_by IS NULL AND verified_at IS NULL AND source_amount IS NOT NULL AND source_amount > 0 AND source_date IS NOT NULL AND length(trim(verification_note))>0));
CREATE OR REPLACE FUNCTION public.tbs_guard_historical_payment_baseline()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public','pg_temp'
AS $function$
BEGIN
 IF NEW.verification_status='HISTORICAL_PAID' AND (TG_OP='INSERT' OR OLD.verification_status IS DISTINCT FROM 'HISTORICAL_PAID') THEN
   IF current_user NOT IN ('postgres','supabase_admin') OR auth.uid() IS NOT NULL THEN
     RAISE EXCEPTION 'Historical payment baselines require an administrative migration';
   END IF;
 END IF;
 IF NEW.verification_status='HISTORICAL_PAID' AND TG_OP='UPDATE' AND OLD.verification_status='HISTORICAL_PAID' AND current_user NOT IN ('postgres','supabase_admin') THEN
   RAISE EXCEPTION 'Historical payment baseline cannot be edited as a verification';
 END IF;
 RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS tbs_guard_historical_payment_baseline_trigger ON public.tbs_payment_certifications;
CREATE TRIGGER tbs_guard_historical_payment_baseline_trigger BEFORE INSERT OR UPDATE ON public.tbs_payment_certifications FOR EACH ROW EXECUTE FUNCTION public.tbs_guard_historical_payment_baseline();
-- The one-time data initialization is separately recorded in tbs_control_audit. Do not auto-classify newly entered backdated payments.
