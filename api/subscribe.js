const signups = require('./_signups.js');

const SOURCE = /^(homepage|newsletter-page|book-page|article(:[a-z0-9-]{1,120})?)$/;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const LIMIT = 5; // requests per visitor in ten minutes

const MESSAGES = {
  newsletter: 'Almost there. If you’re not already subscribed, check your inbox to confirm.',
  book: 'Almost there. If you’re not already on the waitlist, check your inbox to confirm.'
};

// The bot check is on once both keys are set.
const turnstileSiteKey = () => process.env.TURNSTILE_SECRET_KEY ? process.env.TURNSTILE_SITE_KEY || null : null;

async function passedBotCheck(token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`Turnstile ${response.status}`);
  return (await response.json()).success === true;
}

module.exports = async function subscribe(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const reply = (status, message) => res.status(status).json(status === 200 ? { ok: true, message } : { error: message });

  // The forms ask for the public key, so it lives only in the environment.
  if (req.method === 'GET') return res.status(200).json({ turnstile: turnstileSiteKey() });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return reply(405, 'Method not allowed.');
  }
  // The site's own script sends JSON. Bots that just fill in and post the HTML form are turned away.
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
    return reply(415, 'Please turn on JavaScript to sign up.');
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const list = body.list;
  if (!Object.hasOwn(signups.LISTS, list)) return reply(400, 'Unknown signup form.');
  // Bots fill the hidden field. Report success so they do not retry.
  if (body._honey) return reply(200, MESSAGES[list]);

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL.test(email)) return reply(400, 'Please check your email address.');
  const source = typeof body.source === 'string' && SOURCE.test(body.source) ? body.source : 'unknown';

  if (!signups.configured()) {
    console.error('Signup: DATABASE_URL or RESEND_API_KEY is not set.');
    return reply(503, 'Signups are not available right now. Please try again later.');
  }

  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  try {
    // Checked before anything is stored or sent.
    if (turnstileSiteKey() && !await passedBotCheck(body['cf-turnstile-response'], ip)) {
      return reply(400, 'The bot check didn’t pass. Please try again.');
    }
    const sql = signups.database();
    // Only a keyed hash of the address is kept, and only for a day.
    await sql`DELETE FROM signup_rate_limits WHERE window_start < now() - interval '1 day'`;
    // Signups nobody confirmed are not kept.
    await sql`DELETE FROM email_signups WHERE status = 'pending' AND consent_at < now() - interval '7 days'`;
    const [rate] = await sql`
      INSERT INTO signup_rate_limits (bucket) VALUES (${signups.hmac(`ip.${ip}`)})
      ON CONFLICT (bucket) DO UPDATE SET
        hits = CASE WHEN signup_rate_limits.window_start < now() - interval '10 minutes' THEN 1 ELSE signup_rate_limits.hits + 1 END,
        window_start = CASE WHEN signup_rate_limits.window_start < now() - interval '10 minutes' THEN now() ELSE signup_rate_limits.window_start END
      RETURNING hits`;
    if (rate.hits > LIMIT) {
      res.setHeader('Retry-After', '600');
      return reply(429, 'Too many attempts. Please try again in a few minutes.');
    }

    // Both lists wait for a click in the inbox. One row per list and address. Only someone who had left is reset.
    await sql`
      INSERT INTO email_signups (list, email, status, source)
      VALUES (${list}, ${email}, 'pending', ${source})
      ON CONFLICT (list, email) DO UPDATE SET
        status = EXCLUDED.status, source = EXCLUDED.source, subscribed_at = EXCLUDED.subscribed_at,
        consent_at = now(), unsubscribed_at = NULL, last_email_at = NULL
      WHERE email_signups.status = 'unsubscribed'`;

    // Claims the right to send one email, so repeated or simultaneous submissions send nothing more.
    const [claim] = await sql`
      UPDATE email_signups SET last_email_at = now()
      WHERE list = ${list} AND email = ${email} AND status = 'pending'
        AND (last_email_at IS NULL OR last_email_at < now() - interval '10 minutes')
      RETURNING id`;
    if (!claim) return reply(200, MESSAGES[list]);

    try {
      await signups.sendEmail(emailFor(list, email, claim.id));
    } catch (error) {
      console.error('Signup email failed:', error.message);
      await sql`UPDATE email_signups SET last_email_at = NULL WHERE id = ${claim.id}`;
      return reply(502, 'The confirmation email could not be sent. Please try again.');
    }
    return reply(200, MESSAGES[list]);
  } catch (error) {
    console.error('Signup failed:', error);
    return reply(500, 'Something went wrong. Please try again.');
  }
};

function emailFor(list, email, id) {
  const unsubscribe = signups.link('unsubscribe', id);
  if (list === 'newsletter') {
    return {
      to: email, unsubscribe,
      subject: 'Confirm your subscription to The Luck Experiment',
      text: `Hi,\n\nPlease confirm that you want The Luck Experiment, my newsletter about building and selling products with AI:\n${signups.link('confirm', id)}\n\nIf you didn’t ask for this, ignore this email and you won’t hear from me.\n\nTamara\n\nUnsubscribe: ${unsubscribe}`
    };
  }
  return {
    to: email, unsubscribe,
    subject: 'Confirm your place on the waitlist for The Science of Getting Lucky',
    text: `Hi,\n\nPlease confirm that you want to be on the waitlist for my book, The Science of Getting Lucky:\n${signups.link('confirm', id)}\n\nThis does not subscribe you to my newsletter. If you didn’t ask for this, ignore this email and you won’t hear from me.\n\nTamara\n\nLeave the waitlist: ${unsubscribe}`
  };
}
