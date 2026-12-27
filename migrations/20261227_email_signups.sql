-- Newsletter subscribers and the book waitlist. Additive: run on tamara-rocks
-- production (green-leaf-76513978, neondb) before deploying /api/subscribe.
BEGIN;
CREATE TABLE IF NOT EXISTS public.email_signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list text NOT NULL CHECK (list IN ('newsletter', 'book')),
  email text NOT NULL CHECK (email = lower(email) AND length(email) <= 254),
  status text NOT NULL CHECK (status IN ('pending', 'active', 'unsubscribed')),
  source text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now(),
  subscribed_at timestamptz,
  unsubscribed_at timestamptz,
  last_email_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list, email)
);
CREATE TABLE IF NOT EXISTS public.signup_rate_limits (
  bucket text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  hits integer NOT NULL DEFAULT 1
);
CREATE OR REPLACE VIEW public.newsletter_subscribers AS
  SELECT email, subscribed_at, consent_at, source FROM public.email_signups
  WHERE list = 'newsletter' AND status = 'active' ORDER BY subscribed_at;
CREATE OR REPLACE VIEW public.book_waitlist AS
  SELECT email, subscribed_at, consent_at, source FROM public.email_signups
  WHERE list = 'book' AND status = 'active' ORDER BY subscribed_at;
COMMIT;
