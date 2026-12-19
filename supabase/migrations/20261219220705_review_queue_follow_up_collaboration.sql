-- Add a structured follow-up plan while preserving existing reviews and history.
ALTER TABLE public.tbs_review_queue
 ADD COLUMN IF NOT EXISTS requested_on date,
 ADD COLUMN IF NOT EXISTS follow_up_on date,
 ADD COLUMN IF NOT EXISTS next_action text,
 ADD COLUMN IF NOT EXISTS close_task_key text;
ALTER TABLE public.tbs_review_queue ALTER COLUMN requested_on SET DEFAULT ((now() AT TIME ZONE 'America/Puerto_Rico')::date);
-- Legacy records retain their original created_at; the UI displays that date when requested_on is null.
ALTER TABLE public.tbs_review_queue ADD CONSTRAINT tbs_review_close_task_key_check CHECK
 (close_task_key IS NULL OR close_task_key IN ('statements','cards','reconciliation','sales_expenses','payroll','uncategorized','journal','income','balance','report'));
CREATE INDEX IF NOT EXISTS tbs_review_period_follow_up_idx ON public.tbs_review_queue(period_start,follow_up_on)
 WHERE status NOT IN ('RESOLVED','APPROVED');

-- Every update gets a fresh version token for optimistic concurrency.
CREATE OR REPLACE FUNCTION public.tbs_stamp_review_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 NEW.updated_at=clock_timestamp();
 IF NEW.status='RESOLVED' AND OLD.status IS DISTINCT FROM NEW.status AND nullif(btrim(NEW.resolution_note),'') IS NULL THEN
  RAISE EXCEPTION 'A resolution note is required before resolving an issue';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tbs_stamp_review_update_trigger ON public.tbs_review_queue;
CREATE TRIGGER tbs_stamp_review_update_trigger BEFORE UPDATE ON public.tbs_review_queue
 FOR EACH ROW EXECUTE FUNCTION public.tbs_stamp_review_update();

-- Extend the existing audited change history to include the follow-up plan.
CREATE OR REPLACE FUNCTION public.tbs_log_review_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE changes text;
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO public.tbs_review_events(review_id,client_id,actor_id,event_type,detail)
  VALUES(NEW.id,NEW.client_id,auth.uid(),'CREATED',NEW.title);
  RETURN NEW;
 END IF;
 changes=concat_ws(E'\n',
  CASE WHEN NEW.status IS DISTINCT FROM OLD.status THEN 'Estado: '||OLD.status||' → '||NEW.status END,
  CASE WHEN NEW.priority IS DISTINCT FROM OLD.priority THEN 'Prioridad: '||OLD.priority||' → '||NEW.priority END,
  CASE WHEN NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN 'Responsable actualizado' END,
  CASE WHEN NEW.requested_on IS DISTINCT FROM OLD.requested_on THEN 'Fecha de solicitud: '||coalesce(NEW.requested_on::text,'—') END,
  CASE WHEN NEW.due_date IS DISTINCT FROM OLD.due_date THEN 'Fecha límite: '||coalesce(NEW.due_date::text,'—') END,
  CASE WHEN NEW.follow_up_on IS DISTINCT FROM OLD.follow_up_on THEN 'Próximo seguimiento: '||coalesce(NEW.follow_up_on::text,'—') END,
  CASE WHEN NEW.close_task_key IS DISTINCT FROM OLD.close_task_key THEN 'Tarea: '||coalesce(NEW.close_task_key,'General') END,
  CASE WHEN NEW.period_start IS DISTINCT FROM OLD.period_start THEN 'Período: '||coalesce(NEW.period_start::text,'—') END,
  CASE WHEN NEW.title IS DISTINCT FROM OLD.title THEN 'Asunto: '||NEW.title END,
  CASE WHEN NEW.description IS DISTINCT FROM OLD.description THEN 'Detalle: '||coalesce(NEW.description,'—') END,
  CASE WHEN NEW.next_action IS DISTINCT FROM OLD.next_action THEN 'Próxima acción: '||coalesce(NEW.next_action,'—') END,
  CASE WHEN NEW.resolution_note IS DISTINCT FROM OLD.resolution_note THEN 'Solución: '||coalesce(NEW.resolution_note,'—') END);
 IF changes<>'' THEN
  INSERT INTO public.tbs_review_events(review_id,client_id,actor_id,event_type,detail)
  VALUES(NEW.id,NEW.client_id,auth.uid(),CASE WHEN NEW.status IS DISTINCT FROM OLD.status THEN NEW.status ELSE 'UPDATED' END,changes);
 END IF;
 RETURN NEW;
END $$;
-- Only real staff may append their own follow-up messages on a visible review.
-- Existing restrictive private-client policies continue to apply.
DROP POLICY IF EXISTS tbs_review_events_follow_up_insert ON public.tbs_review_events;
CREATE POLICY tbs_review_events_follow_up_insert ON public.tbs_review_events
 FOR INSERT TO authenticated WITH CHECK (
  public.tbs_is_staff() AND actor_id=auth.uid() AND event_type='FOLLOW_UP'
  AND length(btrim(detail)) BETWEEN 1 AND 4000
  AND EXISTS (SELECT 1 FROM public.tbs_review_queue r WHERE r.id=review_id AND r.client_id=tbs_review_events.client_id
    AND NOT EXISTS (SELECT 1 FROM public.tbs_monthly_closes c WHERE c.client_id=r.client_id AND c.period_start=r.period_start AND c.status='CLOSED'))
 );
GRANT SELECT ON public.tbs_review_events TO authenticated;
GRANT INSERT(review_id,client_id,actor_id,event_type,detail) ON public.tbs_review_events TO authenticated;
