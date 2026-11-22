// Isolated Neon branch only. Cloudflare and email delivery are mocked;
// SQL and the actual route handlers are exercised without sending any email.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { neon } = require('@neondatabase/serverless');
const { hashToken } = require('../api/_workshop-confirmation');
const { unsubscribeUrl, readUnsubscribeToken } = require('../api/_unsubscribe');

async function main() {
  assert.equal(process.env.CONFIRM_TEST_BRANCH_ID, 'br-dark-band-b2o0bog0', 'Use the isolated confirmation test branch');
  const sql = neon(process.env.CONFIRM_TEST_DATABASE_URL);
  const baseline = (await sql`SELECT count(*) AS n FROM workshop_signups`)[0].n;
  await sql.query(fs.readFileSync(path.join(__dirname, '../migrations/20261122_workshop_email_confirmation.sql'), 'utf8'));
  assert.equal((await sql`SELECT count(*) AS n FROM workshop_signups`)[0].n, baseline);
  const env = {
    DATABASE_URL: process.env.CONFIRM_TEST_DATABASE_URL,
    RESEND_API_KEY: 'mock-key', RESEND_FROM_EMAIL: 'workshops@example.com',
    TURNSTILE_SECRET_KEY: 'mock-turnstile', UNSUBSCRIBE_SECRET: 'mock-unsubscribe',
  };
  const sent = [], pendingTasks = [], acceptedKeys = new Set();
  let failNextWelcome = false, queries = 0, ip = 0;
  function load(file) {
    const context = { module: { exports: {} }, process: { env }, URLSearchParams, AbortSignal,
      console: { error() {} },
      fetch: async () => ({ ok: true, json: async () => ({ success: true, hostname: 'www.tamara.rocks', action: 'workshop_signup' }) }),
      require(name) {
        if (name === '@neondatabase/serverless') return { neon: () => async (...args) => { queries++; return sql(...args); } };
        if (name === '@vercel/functions') return { waitUntil(p) { pendingTasks.push(p); } };
        if (name === 'crypto') return require('node:crypto');
        if (name === './_email') return require('../api/_email');
        if (name === './_workshop-confirmation') return require('../api/_workshop-confirmation');
        if (name === './_unsubscribe') return { readUnsubscribeToken: token => readUnsubscribeToken(token, env) };
        if (name === 'resend') return { Resend: class {
          emails = { send: async (message, options) => {
            if (failNextWelcome && message.subject.startsWith('Your spot')) {
              failNextWelcome = false; return { error: { message: 'Simulated outage' } };
            }
            if (!acceptedKeys.has(options.idempotencyKey)) {
              sent.push(message); acceptedKeys.add(options.idempotencyKey);
            }
            return { error: null };
          } };
        } };
        throw new Error(`Unexpected dependency ${name}`);
      },
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../api', file), 'utf8'), context);
    return context.module.exports;
  }
  const signup = load('workshop-signup.js'), confirm = load('workshop-confirm.js'), unsubscribe = load('workshop-unsubscribe.js');
  async function request(handler, method, body = {}, query = {}) {
    const res = { headers: {}, setHeader(k,v) { this.headers[k] = v; }, status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; }, send(html) { this.html = html; return this; } };
    await handler({ method, body, query, headers: { 'x-vercel-forwarded-for': `198.51.100.${++ip}` } }, res);
    await Promise.all(pendingTasks.splice(0));
    return res;
  }
  const address = () => `confirmation-${randomBytes(8).toString('hex')}@example.com`;
  const begin = email => request(signup, 'POST', { email, turnstileToken: 'mock-browser-token' });
  const linkToken = email => sent.findLast(m => m.to[0] === email && m.subject.startsWith('Confirm your email')).html.match(/workshop-confirm\?token=([a-f0-9]{64})/)[1];
  const active = async email => Number((await sql`SELECT count(*) AS n FROM workshop_mailable_signups WHERE email = ${email}`)[0].n);
  const email = address();
  const responses = await Promise.all([begin(email), begin(email)]);
  assert.ok(responses.every(r => r.body.confirmationRequired));
  assert.equal(sent.filter(m => m.to[0] === email).length, 1, 'Concurrent signups issue only one verification');
  assert.equal(await active(email), 0, 'Pending addresses are excluded from reminder exports');
  const token = linkToken(email);
  const stored = (await sql`SELECT token_hash FROM workshop_signup_confirmations WHERE email = ${email}`)[0];
  assert.equal(stored.token_hash, hashToken(token));
  assert.notEqual(stored.token_hash, token);
  const beforeGet = queries;
  assert.equal((await request(confirm, 'GET', {}, { token })).code, 200);
  assert.equal(queries, beforeGet, 'Link scanners do not query or change membership');
  assert.equal(await active(email), 0);
  assert.equal(sent.filter(m => m.to[0] === email).length, 1);
  assert.equal((await request(confirm, 'POST', { token })).code, 200);
  assert.equal(await active(email), 1);
  assert.equal(sent.filter(m => m.to[0] === email).length, 2, 'Only confirmation triggers the workshop email');
  await Promise.all([request(confirm, 'POST', { token }), request(confirm, 'POST', { token })]);
  assert.equal(sent.filter(m => m.to[0] === email).length, 2, 'Repeats do not send extra workshop mail');
  assert.equal((await begin(email)).body.alreadyRegistered, true);

  const expired = address();
  await begin(expired);
  const expiredToken = linkToken(expired);
  await sql`UPDATE workshop_signup_confirmations SET issued_at=NOW()-INTERVAL '25 hours', expires_at=NOW()-INTERVAL '1 hour' WHERE email=${expired}`;
  assert.equal((await request(confirm, 'POST', { token: expiredToken })).code, 410);
  assert.equal(await active(expired), 0);

  const blocked = address();
  await sql`INSERT INTO workshop_email_suppressions (email,reason,smtp_status,diagnostic,source_message_id) VALUES (${blocked},'invalid_mailbox','5.1.1','Isolated test only','confirmation-test')`;
  const beforeBlocked = sent.length;
  await begin(blocked);
  assert.equal(sent.length, beforeBlocked);
  assert.equal(await active(blocked), 0);

  const retryEmail = address();
  await begin(retryEmail);
  const retryToken = linkToken(retryEmail);
  failNextWelcome = true;
  assert.equal((await request(confirm, 'POST', { token: retryToken })).code, 502);
  assert.equal(await active(retryEmail), 1, 'Email outage does not lose confirmed registrations');
  assert.equal((await request(confirm, 'POST', { token: retryToken })).code, 200);
  assert.equal(sent.filter(m => m.to[0] === retryEmail).length, 2);

  const cancelEmail = address();
  await begin(cancelEmail);
  const cancelToken = linkToken(cancelEmail);
  const cancelUnsubscribe = new URL(unsubscribeUrl(cancelEmail, env)).searchParams.get('token');
  assert.equal((await request(unsubscribe, 'POST', { token: cancelUnsubscribe })).code, 200);
  assert.equal((await request(confirm, 'POST', { token: cancelToken })).code, 400);
  assert.equal(await active(cancelEmail), 0, 'Unsubscribe invalidates pending links');

  const unsubscribeToken = new URL(unsubscribeUrl(email, env)).searchParams.get('token');
  assert.equal((await request(unsubscribe, 'POST', { token: unsubscribeToken })).code, 200);
  assert.equal((await request(confirm, 'POST', { token })).code, 400);
  assert.equal(await active(email), 0, 'Old confirmed links cannot undo an unsubscribe');
  console.log('PASS: migration preserves existing registrations; pending exclusion, concurrent requests, confirmation, expiry, suppression, provider retry and unsubscribe all verified on the isolated branch. No real emails sent.');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
