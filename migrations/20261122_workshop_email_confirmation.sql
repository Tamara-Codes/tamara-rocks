-- Pending addresses are intentionally separate from the active mailing list.
-- Existing workshop_signups and the suppression-aware mailing view are unchanged.
CREATE TABLE IF NOT EXISTS public.workshop_signup_confirmations (
  email TEXT PRIMARY KEY CHECK (email = lower(btrim(email))),
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  confirmed_at TIMESTAMPTZ,
  welcome_sent_at TIMESTAMPTZ,
  CHECK (expires_at > issued_at),
  CHECK (welcome_sent_at IS NULL OR confirmed_at IS NOT NULL)
);
