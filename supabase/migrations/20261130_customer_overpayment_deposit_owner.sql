-- Attach a deposit to its customer independently of invoice payments.
-- The deposit amount stays on the original bank transaction, while invoice
-- applications and the remaining liability are derived from dated payments.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS credit_customer text;
ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS tbs_transaction_credit_customer_length;
ALTER TABLE public.transactions
  ADD CONSTRAINT tbs_transaction_credit_customer_length
  CHECK (credit_customer IS NULL OR (length(btrim(credit_customer)) BETWEEN 1 AND 256));
COMMENT ON COLUMN public.transactions.credit_customer IS
  'Customer that owns the unapplied portion of this bank deposit. Invoice payment links are stored on invoices.payments.';
