-- Internal trigger functions are not API endpoints. Existing triggers retain execution.
REVOKE EXECUTE ON FUNCTION public.tbs_log_review_change() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tbs_review_critical_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tbs_stamp_review_update() FROM PUBLIC, anon, authenticated;
