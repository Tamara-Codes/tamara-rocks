const { neon } = require('@neondatabase/serverless');
const { Resend } = require('resend');
const { escapeHtml } = require('./_email');
const { hashToken, workshopEmail } = require('./_workshop-confirmation');

function page(res, status, heading, message, token) {
  const action = token
    ? `<form method="POST" action="/api/workshop-confirm"><input type="hidden" name="token" value="${escapeHtml(token)}"><button type="submit">Confirm my email</button></form>`
    : '<a href="/#learn">Back to the workshop</a>';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(status).send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(heading)} — Tamara</title>
<style>*{box-sizing:border-box}body{margin:0;background:#fffaf7;color:#211d1c;font-family:Arial,Helvetica,sans-serif}.page{max-width:580px;margin:64px auto;padding:0 22px}.brand{font:italic 22px Georgia,serif;margin:0 0 28px}main{padding:40px;border:1px solid #f2d2dc;border-radius:24px;background:#fffdfb}.eyebrow{margin:0 0 22px;color:#c52d63;font-size:12px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase}h1{margin:0 0 20px;font:normal 42px/1.1 Georgia,serif;letter-spacing:-1px}.copy{margin:0 0 26px;color:#746d6a;font-size:16px;line-height:1.65}button{display:block;width:100%;padding:15px 22px;border:0;border-radius:9px;background:#211d1c;color:#fff;font:bold 16px/1.4 Arial,sans-serif;cursor:pointer}a{color:#c52d63;font-size:16px;line-height:1.6}.footer{text-align:center;color:#746d6a;font-size:12px;margin:24px 0 0}@media(max-width:420px){.page{margin:30px auto;padding:0 12px}main{padding:30px 24px}h1{font-size:36px}}</style></head>
<body><div class="page"><p class="brand">tamara.rocks</p><main><p class="eyebrow">Free AI workshop</p><h1>${escapeHtml(heading)}</h1><p class="copy">${escapeHtml(message)}</p>${action}</main><p class="footer">Tamara Martinović · AI engineer &amp; educator</p></div></body></html>`);
}

module.exports = async function workshopConfirm(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return page(res, 405, 'Please use your email link', 'Open the confirmation link in your workshop verification email.');
  }
  const token = req.method === 'POST' ? req.body?.token : req.query?.token;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    return page(res, 400, 'This link is invalid', 'Please request a new confirmation email from the workshop signup form.');
  }
  // Email scanners and link previews must never activate a registration.
  if (req.method === 'GET') {
    return page(res, 200, 'Confirm your email', 'Press the button below to finish your signup. I’ll then email your workshop confirmation, followed by reminders and the joining link.', token);
  }
  // With Referrer-Policy: no-referrer, browsers can send Origin: null for
  // ordinary form POSTs. The unguessable email token authorizes the request.
  if (req.headers?.origin && !['null', 'https://www.tamara.rocks', 'https://tamara.rocks'].includes(req.headers.origin)) {
    return page(res, 403, 'Please use your email link', 'Open the link in your verification email and confirm on this website.');
  }
  if (!process.env.DATABASE_URL || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return page(res, 503, 'Please try again shortly', 'Your confirmation could not be completed yet. Please try this button again shortly.', token);
  }
  const tokenHash = hashToken(token);
  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      WITH confirmation AS (
        UPDATE workshop_signup_confirmations p
        SET confirmed_at = COALESCE(p.confirmed_at, NOW())
        WHERE p.token_hash = ${tokenHash} AND p.expires_at > NOW()
          AND (p.confirmed_at IS NULL OR EXISTS (SELECT 1 FROM workshop_signups WHERE email = p.email))
          AND NOT EXISTS (SELECT 1 FROM workshop_email_suppressions WHERE email = p.email)
        RETURNING p.email, p.welcome_sent_at
      ), activated AS (
        INSERT INTO workshop_signups (email)
        SELECT email FROM confirmation
        ON CONFLICT (email) DO NOTHING
        RETURNING email
      )
      SELECT c.email, c.welcome_sent_at FROM confirmation c
      LEFT JOIN activated a ON a.email = c.email
    `;
    if (rows.length === 0) {
      const known = await sql`SELECT expires_at <= NOW() AS expired FROM workshop_signup_confirmations WHERE token_hash = ${tokenHash}`;
      return known[0]?.expired
        ? page(res, 410, 'This link has expired', 'Confirmation links last 24 hours. Please sign up again to receive a fresh link.')
        : page(res, 400, 'This link is no longer valid', 'Please request a new confirmation email from the workshop signup form.');
    }
    const { email, welcome_sent_at: welcomeSentAt } = rows[0];
    if (!welcomeSentAt) {
      try {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const { error } = await resend.emails.send({
          from: process.env.RESEND_FROM_EMAIL,
          to: [email],
          replyTo: 'tamara@nosastra.co',
          ...workshopEmail(email, process.env),
        }, { idempotencyKey: `workshop-confirmed-${tokenHash}` });
        if (error) throw new Error('Workshop email was not accepted.');
        await sql`UPDATE workshop_signup_confirmations SET welcome_sent_at = NOW() WHERE token_hash = ${tokenHash}`;
      } catch {
        console.error('Confirmed workshop email could not be completed.');
        return page(res, 502, 'Your email is confirmed', 'Your place is saved, but the workshop email could not be sent yet. Press the button below to retry.', token);
      }
    }
    return page(res, 200, 'You’re confirmed!', 'Your place is saved for Thursday, 26 November at 18:00 CET. Check your inbox for the workshop confirmation. I’ll email reminders and the joining link before we begin.');
  } catch {
    console.error('Workshop email confirmation failed.');
    return page(res, 502, 'Please try again', 'We couldn’t complete your confirmation yet. Please try this button again shortly.', token);
  }
};
