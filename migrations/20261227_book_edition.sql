-- The edition chosen when reserving the book. Additive: run after 20261227_email_signups.sql.
BEGIN;
ALTER TABLE public.email_signups ADD COLUMN IF NOT EXISTS edition text CHECK (edition IN ('ebook', 'paperback'));
CREATE OR REPLACE VIEW public.book_waitlist AS
  SELECT email, subscribed_at, consent_at, source, edition FROM public.email_signups
  WHERE list = 'book' AND status = 'active' ORDER BY subscribed_at;
COMMIT;
