# Free workshop bot protection

The free signup form uses the Cloudflare Turnstile managed widget named
`tamara.rocks free workshop`. Hosting and DNS remain on Vercel.

The public site key is in `index.html`. The corresponding secret must be set as
`TURNSTILE_SECRET_KEY` in the Vercel production environment before deployment.
Never place the secret in browser code or Git.

The endpoint rejects missing or invalid tokens before touching the signup
database or sending email. It requires a successful Siteverify response for
`tamara.rocks` or `www.tamara.rocks` and action `workshop_signup`. Verification
times out after ten seconds and refuses signup if verification is unavailable.
Existing honeypot and rate limits remain in place.

Visitors receive a fresh token after a failed signup attempt. Expired tokens
disable submission until refreshed. If the widget cannot load, the form offers
a refresh or email contact path. The signup button stays disabled without a
verified token.

After the bot check, new addresses receive an email-verification link and remain
in `workshop_signup_confirmations`. Only a submitted, unexpired confirmation adds
them to the active mailing list and triggers the workshop acknowledgement.
See `workshop-mailing.md` for the mailing-list and unsubscribe rules. Existing
registrations are not modified. Gmail-alias deduplication remains separate.

Run `node --test tests/workshop-signup-latency.test.cjs` for server rejection,
normal signup, token handling, retries and frontend checks.
