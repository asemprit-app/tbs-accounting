ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS financial_reports_required boolean NOT NULL DEFAULT true;
ALTER TABLE public.tbs_monthly_closes ADD COLUMN IF NOT EXISTS financial_reports_required_at_close boolean;
CREATE OR REPLACE FUNCTION public.tbs_report_requirement_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.financial_reports_required AND NOT OLD.financial_reports_required THEN
   UPDATE public.tbs_monthly_closes c
      SET status='IN_PROGRESS',updated_at=now()
    WHERE c.client_id=NEW.id AND c.status='READY_FOR_REVIEW'
      AND NOT EXISTS (SELECT 1 FROM public.tbs_close_tasks t WHERE t.close_id=c.id AND t.task_key='report' AND t.status IN ('DONE','NOT_APPLICABLE'));
 END IF;
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.tbs_validate_close_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE missing_count int; critical_count int; report_required boolean;
BEGIN
 IF TG_OP='UPDATE' AND OLD.status='CLOSED' AND NEW.status IS DISTINCT FROM OLD.status THEN
   RAISE EXCEPTION 'An approved close cannot be reopened through normal workflow';
 END IF;
 IF NEW.status IN ('READY_FOR_REVIEW','CLOSED') AND
    (TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status) THEN
   SELECT COALESCE(c.financial_reports_required,true) INTO report_required FROM public.clients c WHERE c.id=NEW.client_id;
   report_required:=COALESCE(report_required,true);
   SELECT COUNT(*) INTO missing_count FROM (
      SELECT unnest(ARRAY['statements','cards','reconciliation','sales_expenses','payroll',
        'uncategorized','journal','income','balance','report']) AS task_key
   ) required
   WHERE (required.task_key<>'report' OR report_required) AND NOT EXISTS (
     SELECT 1 FROM public.tbs_close_tasks task
      WHERE task.close_id=NEW.id AND task.task_key=required.task_key
        AND task.status IN ('DONE','NOT_APPLICABLE')
   );
   IF missing_count>0 THEN
     RAISE EXCEPTION 'Applicable monthly close tasks must be DONE or NOT_APPLICABLE; % still pending',missing_count;
   END IF;
   SELECT COUNT(*) INTO critical_count FROM public.tbs_review_queue r
    WHERE r.client_id=NEW.client_id AND r.period_start=NEW.period_start
      AND r.priority IN ('HIGH','URGENT') AND r.status NOT IN ('RESOLVED','APPROVED');
   IF critical_count>0 THEN
     RAISE EXCEPTION 'Resolve HIGH or URGENT review items before completing monthly close';
   END IF;
 END IF;
 IF NEW.status='CLOSED' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
   IF TG_OP='INSERT' OR OLD.status<>'READY_FOR_REVIEW' THEN
     RAISE EXCEPTION 'Monthly close must be READY_FOR_REVIEW before supervisor approval';
   END IF;
   IF NEW.assigned_to IS NULL THEN
     RAISE EXCEPTION 'Assign a preparer before supervisor approval';
   END IF;
   IF auth.uid() IS NULL OR auth.uid()=NEW.assigned_to THEN
     RAISE EXCEPTION 'Supervisor must be different from assigned preparer';
   END IF;
   NEW.reviewed_by:=auth.uid();
   NEW.closed_by:=auth.uid();
   NEW.closed_at:=now();
   NEW.financial_reports_required_at_close:=report_required;
 END IF;
 RETURN NEW;
END $function$
;
DROP TRIGGER IF EXISTS tbs_report_requirement_changed_trigger ON public.clients;
CREATE TRIGGER tbs_report_requirement_changed_trigger AFTER UPDATE OF financial_reports_required ON public.clients FOR EACH ROW WHEN (OLD.financial_reports_required IS DISTINCT FROM NEW.financial_reports_required) EXECUTE FUNCTION public.tbs_report_requirement_changed();
