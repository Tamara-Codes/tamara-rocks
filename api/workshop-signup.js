const { neon } = require('@neondatabase/serverless');
const { Resend } = require('resend');
const { waitUntil } = require('@vercel/functions');
const { createHash, randomBytes } = require('crypto');
const { hashToken, verificationEmail } = require('./_workshop-confirmation');

function isValidEmail(email) {
  if (email.length > 254 || /\s/.test(email)) return false;
  const at = email.lastIndexOf('@');
  if (at <= 0 || at !== email.indexOf('@')) return false;

  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (domain.length > 253 || domain.includes('..')) return false;

  const labels = domain.split('.');
  return labels.length >= 2 && labels.every((label) =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)
  );
}

function getClientIp(req) {
  const forwarded = req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return String(value || 'unknown').split(',')[0].trim();
}

function rateLimitKey(scope, value) {
  const secret = process.env.RATE_LIMIT_SALT || process.env.DATABASE_URL;
  return createHash('sha256').update(`${scope}:${value}:${secret}`).digest('hex');
}

// The rate-limit table is created by migration, never in the signup request.
// RETURNING links each step so blocked requests cannot insert a signup.
async function savePendingSignup(sql, email, ip, tokenHash) {
  const rows = await sql`
    WITH ip_limit AS (
      INSERT INTO workshop_signup_rate_limits (key, window_started_at, attempts)
      VALUES (${rateLimitKey('ip', ip)}, NOW(), 1)
      ON CONFLICT (key) DO UPDATE SET
        window_started_at = CASE
          WHEN workshop_signup_rate_limits.window_started_at < NOW() - INTERVAL '15 minutes' THEN NOW()
          ELSE workshop_signup_rate_limits.window_started_at
        END,
        attempts = CASE
          WHEN workshop_signup_rate_limits.window_started_at < NOW() - INTERVAL '15 minutes' THEN 1
          ELSE workshop_signup_rate_limits.attempts + 1
        END
      RETURNING attempts
    ), email_limit AS (
      INSERT INTO workshop_signup_rate_limits (key, window_started_at, attempts)
      SELECT ${rateLimitKey('email', email)}, NOW(), 1
      FROM ip_limit WHERE attempts <= 5
      ON CONFLICT (key) DO UPDATE SET
        window_started_at = CASE
          WHEN workshop_signup_rate_limits.window_started_at < NOW() - INTERVAL '1 hour' THEN NOW()
          ELSE workshop_signup_rate_limits.window_started_at
        END,
        attempts = CASE
          WHEN workshop_signup_rate_limits.window_started_at < NOW() - INTERVAL '1 hour' THEN 1
          ELSE workshop_signup_rate_limits.attempts + 1
        END
      RETURNING attempts
    ), pending AS (
      INSERT INTO workshop_signup_confirmations (email, token_hash, expires_at)
      SELECT ${email}, ${tokenHash}, NOW() + INTERVAL '24 hours'
      FROM email_limit WHERE attempts <= 3
        AND NOT EXISTS (SELECT 1 FROM workshop_signups WHERE email = ${email})
        AND NOT EXISTS (SELECT 1 FROM workshop_email_suppressions WHERE email = ${email})
      ON CONFLICT (email) DO UPDATE SET
        token_hash = EXCLUDED.token_hash,
        issued_at = NOW(),
        expires_at = EXCLUDED.expires_at,
        confirmed_at = NULL,
        welcome_sent_at = NULL
      WHERE workshop_signup_confirmations.issued_at < NOW() - INTERVAL '5 minutes'
      RETURNING email
    )
    SELECT
      (SELECT attempts <= 5 FROM ip_limit) AS ip_allowed,
      COALESCE((SELECT attempts <= 3 FROM email_limit), FALSE) AS email_allowed,
      EXISTS(SELECT 1 FROM pending) AS inserted,
      EXISTS(SELECT 1 FROM workshop_signups WHERE email = ${email}) AS already_registered
  `;
  return rows[0];
}

async function verifyTurnstile(token, ip) {
  const body = new URLSearchParams({
    secret: process.env.TURNSTILE_SECRET_KEY,
    response: token,
  });
  if (ip && ip !== 'unknown') body.set('remoteip', ip);
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return false;
    const result = await response.json();
    return result.success === true &&
      ['tamara.rocks', 'www.tamara.rocks'].includes(result.hostname) &&
      result.action === 'workshop_signup';
  } catch {
    return false;
  }
}

module.exports = async function workshopSignup(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const honeypot = String(req.body?._honey || '').trim();
  if (honeypot) {
    return res.status(200).json({ ok: true });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  if (!process.env.DATABASE_URL || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return res.status(500).json({ error: 'Workshop signup is not configured yet.' });
  }

  if (!process.env.TURNSTILE_SECRET_KEY) {
    return res.status(503).json({ error: 'Signup verification is temporarily unavailable. Please try again shortly.' });
  }
  const token = req.body?.turnstileToken;
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048 ||
      !(await verifyTurnstile(token, getClientIp(req)))) {
    return res.status(400).json({ error: 'Bot check failed. Please try the verification again.' });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const confirmationToken = randomBytes(32).toString('hex');
    const tokenHash = hashToken(confirmationToken);
    const signup = await savePendingSignup(sql, email, getClientIp(req), tokenHash);
    if (!signup.ip_allowed || !signup.email_allowed) {
      return res.status(429).json({ error: 'Please wait a little before trying again.' });
    }

    if (signup.already_registered) {
      return res.status(200).json({ ok: true, alreadyRegistered: true });
    }
    if (!signup.inserted) {
      return res.status(200).json({ ok: true, confirmationRequired: true });
    }

    // Keep email delivery alive after responding, without delaying the saved signup.
    waitUntil((async () => {
      try {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const message = verificationEmail(email, confirmationToken, process.env);
        const { error } = await resend.emails.send({
          from: process.env.RESEND_FROM_EMAIL,
          to: [email],
          replyTo: 'tamara@nosastra.co',
          ...message,
        }, { idempotencyKey: `workshop-verify-${tokenHash}` });

        if (error) throw new Error(error.message || 'Resend could not send the confirmation email.');
      } catch (error) {
        // The address stays pending and can request another link after five minutes.
        console.error('Workshop verification email failed.');
      }
    })());

    return res.status(200).json({ ok: true, confirmationRequired: true });
  } catch (error) {
    console.error('Workshop signup failed.');
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
