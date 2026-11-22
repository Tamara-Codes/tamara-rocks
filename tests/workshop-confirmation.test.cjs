const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const { hashToken } = require('../api/_workshop-confirmation');
const token = 'a'.repeat(64);

function fixture(options = {}) {
  const queries = [], sent = [];
  let delivered = false;
  const env = { DATABASE_URL: 'test', RESEND_API_KEY: 'test', RESEND_FROM_EMAIL: 'tamara@example.com' };
  const context = {
    module: { exports: {} }, process: { env }, console: { error() {} },
    require(name) {
      if (name === './_email') return require('../api/_email');
      if (name === './_workshop-confirmation') return require('../api/_workshop-confirmation');
      if (name === '@neondatabase/serverless') return { neon() { return async (strings, ...values) => {
        const query = strings.join('?');
        queries.push({ query, values });
        if (options.databaseError) throw new Error('Database unavailable');
        if (query.includes('WITH confirmation AS')) {
          return options.invalid || options.expired || options.unsubscribed || options.suppressed
            ? [] : [{ email: 'jane@example.com', welcome_sent_at: delivered ? 'now' : null }];
        }
        if (query.includes('SELECT expires_at')) return options.invalid ? [] : [{ expired: !!options.expired }];
        if (query.includes('SET welcome_sent_at')) { delivered = true; return []; }
        throw new Error('Unexpected query');
      }; } };
      if (name === 'resend') return { Resend: class {
        emails = { send: async (message, sendOptions) => {
          assert.match(queries[0].query, /INSERT INTO workshop_signups/);
          sent.push({ message, options: sendOptions });
          return { error: options.sendError ? { message: 'Provider unavailable' } : null };
        } };
      } };
      throw new Error(`Unexpected dependency ${name}`);
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../api/workshop-confirm'), 'utf8'), context);
  return { queries, sent, env, async request(method = 'POST', value = token, origin) {
    const res = { headers: {}, setHeader(k,v) { this.headers[k] = v; },
      status(code) { this.code = code; return this; }, send(html) { this.html = html; return this; } };
    await context.module.exports({ method, headers: { origin }, query: { token: value }, body: { token: value } }, res);
    return res;
  } };
}

test('opening or scanning the email link never adds a subscriber or sends workshop mail', async () => {
  const f = fixture();
  const response = await f.request('GET');
  assert.equal(response.code, 200);
  assert.match(response.html, /method="POST" action="\/api\/workshop-confirm"/);
  assert.match(response.html, /Confirm my email/);
  assert.equal(f.queries.length, 0);
  assert.equal(f.sent.length, 0);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.equal(response.headers['Referrer-Policy'], 'no-referrer');
  assert.match(response.headers['Content-Security-Policy'], /default-src 'none'/);
});

test('confirming activates the signup before sending the original workshop email', async () => {
  const f = fixture();
  assert.equal((await f.request()).code, 200);
  assert.equal(f.sent.length, 1);
  assert.equal(f.queries[0].values[0], hashToken(token));
  assert.match(f.queries[0].query, /expires_at > NOW\(\)/);
  assert.match(f.queries[0].query, /workshop_email_suppressions/);
  assert.match(f.sent[0].message.subject, /Your spot is saved/);
  assert.match(f.sent[0].message.html, /26 November 2026/);
  assert.match(f.sent[0].message.html, /unsubscribe\?token=/);
  assert.equal(f.sent[0].message.replyTo, 'tamara@nosastra.co');
  assert.equal(f.sent[0].options.idempotencyKey, `workshop-confirmed-${hashToken(token)}`);
});

test('repeat confirmation clicks do not send another workshop email', async () => {
  const f = fixture();
  await f.request();
  assert.equal((await f.request()).code, 200);
  assert.equal(f.sent.length, 1);
});

test('privacy-preserving browser form posts with Origin null can confirm', async () => {
  const f = fixture();
  assert.equal((await f.request('POST', token, 'null')).code, 200);
  assert.equal(f.sent.length, 1);
});

test('unknown, expired, suppressed or unsubscribed tokens never receive workshop mail', async () => {
  for (const options of [{ invalid: true }, { expired: true }, { suppressed: true }, { unsubscribed: true }]) {
    const f = fixture(options);
    assert.equal((await f.request()).code, options.expired ? 410 : 400);
    assert.equal(f.sent.length, 0);
  }
});

test('malformed tokens, foreign-origin posts and unsupported methods stop before storage', async () => {
  const f = fixture();
  for (const value of ['', [], {}, 'a'.repeat(63), 'a'.repeat(65)]) {
    assert.equal((await f.request('POST', value)).code, 400);
  }
  assert.equal((await f.request('POST', token, 'https://attacker.example')).code, 403);
  assert.equal((await f.request('DELETE')).code, 405);
  assert.equal(f.queries.length, 0);
  assert.equal(f.sent.length, 0);
});

test('provider failure keeps the confirmed signup and offers an idempotent retry', async () => {
  const f = fixture({ sendError: true });
  const first = await f.request();
  const retry = await f.request();
  assert.equal(first.code, 502);
  assert.match(first.html, /Your email is confirmed/);
  assert.match(first.html, /method="POST"/);
  assert.equal(retry.code, 502);
  assert.equal(f.sent[0].options.idempotencyKey, f.sent[1].options.idempotencyKey);
  assert.doesNotMatch(f.queries.map(q => q.query).join(' '), /DELETE FROM/);
});

test('storage and configuration failures never claim successful confirmation', async () => {
  const f = fixture({ databaseError: true });
  assert.equal((await f.request()).code, 502);
  assert.equal(f.sent.length, 0);
  const missing = fixture();
  delete missing.env.DATABASE_URL;
  assert.equal((await missing.request()).code, 503);
  assert.equal(missing.queries.length, 0);
});
