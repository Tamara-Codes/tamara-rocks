-- Run only on tamara-rocks production (green-leaf-76513978,
-- br-patient-mode-b20u3di5, neondb) after the workshop service is retired.
-- The owner requested complete deletion of free and paid workshop data.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP VIEW IF EXISTS public.workshop_mailable_signups;
DROP FUNCTION IF EXISTS public.workshop_reserve(uuid, text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.workshop_manage_booking(uuid, text, text, text, text);
DROP FUNCTION IF EXISTS public.workshop_expire_session(text);
DROP FUNCTION IF EXISTS public.workshop_queue_email(uuid, text, text);
DROP TABLE IF EXISTS
  public.workshop_booking_email_outbox,
  public.workshop_booking_rate_limits,
  public.workshop_bookings,
  public.workshop_email_suppressions,
  public.workshop_feedback,
  public.workshop_feedback_rate_limits,
  public.workshop_sessions,
  public.workshop_signup_confirmations,
  public.workshop_signup_rate_limits,
  public.workshop_signups;
COMMIT;
