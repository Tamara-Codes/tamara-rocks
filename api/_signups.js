// Shared by /api/subscribe and /api/subscription. Files starting with _ are not routes.
const crypto = require('node:crypto');
const { neon } = require('@neondatabase/serverless');
const { header, footer } = require('../shared-nav.js');

const DEFAULT_FROM = 'tamara.rocks <contact@tamara.rocks>';
const REPLY_TO = 'codewithtamara@gmail.com';
const LISTS = {
  newsletter: { name: 'The Luck Experiment', segment: 'RESEND_SEGMENT_ID' },
  book: { name: 'the book waitlist', segment: 'RESEND_BOOK_SEGMENT_ID' }
};

const siteUrl = () => (process.env.SITE_URL || 'https://www.tamara.rocks').replace(/\/+$/, '');
const secret = () => process.env.UNSUBSCRIBE_SECRET || process.env.RESEND_API_KEY;
const configured = () => Boolean(process.env.DATABASE_URL && process.env.RESEND_API_KEY);
const database = () => neon(process.env.DATABASE_URL);

const hmac = value => crypto.createHmac('sha256', secret()).update(value).digest('base64url');
const link = (action, id) => `${siteUrl()}/api/subscription?action=${action}&id=${id}&sig=${hmac(`${action}.${id}`)}`;

function validLink(action, id, sig) {
  if (!secret() || typeof sig !== 'string') return false;
  const expected = Buffer.from(hmac(`${action}.${id}`));
  const given = Buffer.from(sig);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

async function resend(method, path, body) {
  const response = await fetch(`https://api.resend.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);
}

const sendEmail = ({ to, subject, text, unsubscribe }) => resend('POST', '/emails', {
  from: process.env.RESEND_FROM_EMAIL || DEFAULT_FROM,
  to,
  reply_to: REPLY_TO,
  subject,
  text,
  headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
});

// Keeps the list's Resend segment in step, so editions can be sent from Resend by hand.
// Does nothing until the segment's ID is set. Neon stays the record, so a failure is only logged.
async function syncSegment(list, email, active) {
  const segment = process.env[LISTS[list].segment];
  if (!segment) return;
  const contact = `/contacts/${encodeURIComponent(email)}`;
  try {
    if (!active) return await resend('DELETE', `${contact}/segments/${segment}`);
    // Creating fails when the contact already exists, so the next two calls cover that case.
    await resend('POST', '/contacts', { email, segments: [{ id: segment }] }).catch(() => {});
    // The signup was confirmed from the inbox, so it may undo an earlier Resend unsubscribe.
    await resend('PATCH', contact, { unsubscribed: false });
    await resend('POST', `${contact}/segments/${segment}`);
  } catch (error) {
    console.error(`Resend segment sync failed (${list}):`, error.message);
  }
}

const escape = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A small page in the site's own design, for links opened from an email.
function sendPage(res, status, title, message, action) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.statusCode = status;
  res.end(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex">
    <title>${escape(title)} | Tamara</title>
    <link rel="stylesheet" href="/styles.css">
    <link rel="stylesheet" href="/stories.css">
    <link rel="stylesheet" href="/signup.css">
    <link rel="stylesheet" href="/site-shell.css">
    <script defer src="/shared-nav.js"></script>
</head>
<body>
    ${header()}
    <main class="stories signup-result">
        <h1 class="story-heading">${escape(title)}</h1>
        <p>${escape(message)}</p>${action ? `
        <form method="post" action="${escape(action.url)}"><button class="offer-button signup-button" type="submit">${escape(action.label)}</button></form>` : ''}
        <p><a class="stories-back" href="/">← Back to the homepage</a></p>
    </main>
    ${footer()}
</body>
</html>`);
}

module.exports = { LISTS, siteUrl, secret, configured, database, hmac, link, validLink, sendEmail, syncSegment, sendPage };
