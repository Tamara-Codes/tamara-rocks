# Newsletter and book waitlist

Signups are stored in Neon, table `email_signups` (`list` is `newsletter` or `book`).
People join as soon as they submit the form, and get one welcome email with an unsubscribe link.
New and reactivated registrations also send one owner notification to `codewithtamara@gmail.com`, with the signup email, list, source and book edition (if applicable). Duplicate active registrations do not notify the owner. Notification failures are logged and do not block signup or the subscriber's welcome email.
Bot protection: hidden field, JSON-only, 5 attempts per visitor per 10 minutes, one email per address per 10 minutes, and Cloudflare Turnstile.

Turnstile is **off until both** `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set in Vercel. In Cloudflare, create a Turnstile widget (mode: Managed) for `tamara.rocks` and `www.tamara.rocks`, then copy its two keys and redeploy.

## Before deploying
1. Run `migrations/20261227_email_signups.sql`, then `20261227_book_edition.sql`, on the production database.
2. Vercel needs `DATABASE_URL` and `RESEND_API_KEY`. Keep `UNSUBSCRIBE_SECRET` unchanged, or old email links stop working.
3. Optional: create two segments in Resend and set `RESEND_SEGMENT_ID` (newsletter) and `RESEND_BOOK_SEGMENT_ID` (waitlist). New signups are then added to them automatically.

## Sending an edition
- With a segment: in Resend, create a Broadcast to that segment. Include `{{{RESEND_UNSUBSCRIBE_URL}}}`.
- Without one, or for people who joined before the segment existed: export and import into Resend.

      node --env-file=.env.local scripts/export-subscribers.cjs newsletter > subscribers.csv

  Delete the file afterwards. In the Neon console, the views `newsletter_subscribers` and `book_waitlist` show the same lists.

Someone who unsubscribes through a Broadcast is recorded in Resend, not in Neon, and Resend skips them, even if they sign up on the site again.
When importing a fresh export, do not choose an option that sets existing contacts back to subscribed.
