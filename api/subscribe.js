const signups = require('./_signups.js');

const SOURCE = /^(homepage|newsletter-page|book-page|article(:[a-z0-9-]{1,120})?)$/;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const EDITIONS = { ebook: 'e-book (€7.90)', paperback: 'paperback (€14.90 + shipping)' };
const LIMIT = 5; // requests per visitor in ten minutes

const MESSAGES = {
  newsletter: 'You’re subscribed. Welcome to The Luck Experiment.',
  book: 'Your copy is reserved. I’ll email you before the book launches.'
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
  const edition = list === 'book' ? body.edition : null;
  if (list === 'book' && !Object.hasOwn(EDITIONS, edition)) return reply(400, 'Please choose an edition.');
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

    // One row per list and address. Only someone who is not on the list is reset.
    const [newSignup] = await sql`
      INSERT INTO email_signups (list, email, status, source, subscribed_at)
      VALUES (${list}, ${email}, 'active', ${source}, now())
      ON CONFLICT (list, email) DO UPDATE SET
        status = 'active', source = EXCLUDED.source, subscribed_at = now(),
        consent_at = now(), unsubscribed_at = NULL, last_email_at = NULL
      WHERE email_signups.status <> 'active'
      RETURNING id`;
    // Someone who has already reserved can change their mind about the edition.
    if (edition) await sql`UPDATE email_signups SET edition = ${edition} WHERE list = ${list} AND email = ${email}`;

    // Only a new or reactivated registration triggers an owner alert. A retry of
    // the welcome email must not send another owner alert.
    if (newSignup) {
      try {
        await signups.sendEmail({
          to: 'codewithtamara@gmail.com',
          subject: list === 'book' ? 'New book reservation' : 'New newsletter subscriber',
          text: `Email: ${email}\nList: ${list}\nSource: ${source}${edition ? `\nEdition: ${edition}` : ''}`
        });
      } catch (error) {
        console.error('Signup owner notification failed:', error.message);
      }
    }

    // Claims the right to send the welcome email, so repeated or simultaneous submissions send nothing more.
    const [claim] = await sql`
      UPDATE email_signups SET last_email_at = now()
      WHERE list = ${list} AND email = ${email} AND status = 'active' AND last_email_at IS NULL
      RETURNING id`;
    if (!claim) return reply(200, MESSAGES[list]);

    await signups.syncSegment(list, email, true);
    try {
      await signups.sendEmail(emailFor(list, email, claim.id, edition));
    } catch (error) {
      // The signup is saved, so only the next attempt's email is affected.
      console.error('Signup email failed:', error.message);
      await sql`UPDATE email_signups SET last_email_at = NULL WHERE id = ${claim.id}`;
    }
    return reply(200, MESSAGES[list]);
  } catch (error) {
    console.error('Signup failed:', error);
    return reply(500, 'Something went wrong. Please try again.');
  }
};

function emailFor(list, email, id, edition) {
  const unsubscribe = signups.link('unsubscribe', id);
  if (list === 'newsletter') {
    return {
      to: email, unsubscribe,
      subject: 'Welcome to The Luck Experiment',
      text: `Hi,\n\nYou’re subscribed to The Luck Experiment, my weekly newsletter about building and selling products with AI. The next edition will land in your inbox.\n\nTamara\n\nDidn’t sign up, or changed your mind? Unsubscribe: ${unsubscribe}`
    };
  }
  return {
    to: email, unsubscribe,
    subject: 'Your copy of The Science of Getting Lucky is reserved',
    text: `Hi,\n\nYou’ve reserved a copy of my book, The Science of Getting Lucky: ${EDITIONS[edition]}. No payment is needed now. Final pricing will be confirmed before launch, and I’ll email you then.\n\nThis does not subscribe you to my newsletter.\n\nTamara\n\nDidn’t sign up, or changed your mind? Cancel your reservation: ${unsubscribe}`
  };
}
