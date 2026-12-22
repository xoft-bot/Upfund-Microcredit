BEGIN;

ALTER FUNCTION public.validate_active_ledger_account()
  SET search_path TO pg_catalog, public, pg_temp;
ALTER FUNCTION public.reject_closed_period_ledger_posting()
  SET search_path TO pg_catalog, public, pg_temp;

COMMIT;
