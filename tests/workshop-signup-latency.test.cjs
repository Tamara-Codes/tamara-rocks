const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../api/workshop-signup.js'), 'utf8');

function fixture(options = {}) {
  const queries = [], pending = [], sent = [], errors = [], verifications = [];
  let saved = false;
  const context = {
    module: { exports: {} },
    process: { env: {
      DATABASE_URL: 'test-database', RESEND_API_KEY: 'test-key',
      RESEND_FROM_EMAIL: 'workshops@example.com',
      TURNSTILE_SECRET_KEY: options.missingSecret ? '' : 'test-turnstile-secret',
    } },
    URLSearchParams, AbortSignal,
    fetch: async (url, init) => {
      verifications.push({ url, init });
      assert.equal(queries.length, 0, 'bot check must finish before any database call');
      assert.equal(sent.length, 0, 'bot check must finish before sending email');
      if (options.verificationError) throw new Error('Verification unavailable');
      return { ok: options.verificationHttpOk !== false, json: async () =>
        options.verification || { success: true, hostname: 'www.tamara.rocks', action: 'workshop_signup' } };
    },
    console: { error(...args) { errors.push(args); } },
    require(name) {
      if (name === 'crypto') return require('node:crypto');
      if (name === './_email') return require('../api/_email');
      if (name === './_unsubscribe') return require('../api/_unsubscribe');
      if (name === './_workshop-confirmation') return require('../api/_workshop-confirmation');
      if (name === '@vercel/functions') return { waitUntil(promise) { pending.push(promise); } };
      if (name === '@neondatabase/serverless') return { neon() {
        return async (strings, ...values) => {
          queries.push({ query: strings.join('?'), values });
          if (options.databaseError) throw new Error('Database unavailable');
          saved = !options.existing && !options.ipBlocked && !options.emailBlocked && !options.pending && !options.suppressed;
          return [{ ip_allowed: !options.ipBlocked, email_allowed: !options.emailBlocked, inserted: saved, already_registered: !!options.existing }];
        };
      } };
      if (name === 'resend') return { Resend: class {
        emails = { send: async (message) => {
          assert.equal(saved, true, 'email must start only after the signup is saved');
          sent.push(message);
          return options.delivery ? options.delivery : { error: options.sendError || null };
        } };
      } };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  };
  vm.runInNewContext(source, context);
  return { queries, pending, sent, errors, verifications, async request(email = 'jane@example.com', body = {}) {
    const res = {
      setHeader() {}, status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await context.module.exports({ method: 'POST', headers: { 'x-forwarded-for': '192.0.2.1' }, body: { email, turnstileToken: 'valid-test-token', ...body } }, res);
    return res;
  } };
}

test('responds after one database call while email delivery is still pending', { timeout: 2000 }, async () => {
  let finishDelivery;
  const delivery = new Promise(resolve => { finishDelivery = resolve; });
  const f = fixture({ delivery });
  try {
    const res = await f.request();
    assert.equal(res.code, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.confirmationRequired, true);
    assert.equal(f.queries.length, 1);
    assert.doesNotMatch(f.queries[0].query, /CREATE TABLE|DELETE FROM/);
    assert.equal(f.pending.length, 1, 'Vercel must keep the email task alive');
    assert.equal(f.sent.length, 1);
    assert.match(f.sent[0].subject, /^Confirm your email/);
    assert.match(f.sent[0].html, /workshop-confirm\?token=[a-f0-9]{64}/);
    assert.doesNotMatch(f.sent[0].html, /Your spot is saved|meet\.google\.com/);
    assert.match(f.queries[0].query, /INSERT INTO workshop_signup_confirmations/);
    assert.doesNotMatch(f.queries[0].query, /INSERT INTO workshop_signups\s*\(/);
    assert.match(f.sent[0].html, /unsubscribe\?token=/);
  } finally {
    finishDelivery({ error: null });
    await Promise.all(f.pending);
  }
});

test('email failure is handled without removing a saved registration', async () => {
  const f = fixture({ sendError: { message: 'Provider unavailable' } });
  assert.equal((await f.request()).code, 200);
  await Promise.all(f.pending);
  assert.equal(f.errors.length, 1);
  assert.equal(f.queries.length, 1);
});

test('database failure cannot show success or queue a confirmation email', async () => {
  const f = fixture({ databaseError: true });
  assert.equal((await f.request()).code, 500);
  assert.equal(f.pending.length, 0);
  assert.equal(f.sent.length, 0);
});

test('existing signup succeeds without sending another email', async () => {
  const f = fixture({ existing: true });
  const res = await f.request();
  assert.equal(res.code, 200);
  assert.equal(res.body.alreadyRegistered, true);
  assert.equal(f.pending.length, 0);
});

test('pending cooldowns and suppressed mailboxes do not trigger another verification email', async () => {
  for (const options of [{ pending: true }, { suppressed: true }]) {
    const f = fixture(options);
    const res = await f.request();
    assert.equal(res.body.confirmationRequired, true);
    assert.equal(f.pending.length, 0);
    assert.equal(f.sent.length, 0);
  }
});

test('either exceeded rate limit prevents success and email delivery', async () => {
  for (const options of [{ ipBlocked: true }, { emailBlocked: true }]) {
    const f = fixture(options);
    assert.equal((await f.request()).code, 429);
    assert.equal(f.pending.length, 0);
    assert.equal(f.sent.length, 0);
  }
});

test('invalid addresses are rejected before any database call', async () => {
  const f = fixture();
  assert.equal((await f.request('invalid')).code, 400);
  assert.equal(f.queries.length, 0);
});

function formFixture() {
  const script = fs.readFileSync(path.join(__dirname, '../workshop-signup-form.js'), 'utf8');
  const events = {}, attrs = {}, alerts = [];
  const status = { textContent: 'Checking your browser…' };
  const slot = { dataset: { sitekey: 'test-site-key' }, clientWidth: 350 };
  const requests = [];
  let widgetOptions, resets = 0;
  const button = {
    textContent: 'Save my spot', disabled: false,
    setAttribute(name, value) { attrs[name] = value; },
    removeAttribute(name) { delete attrs[name]; },
  };
  const success = { shown: false, classList: { add() { success.shown = true; } } };
  const form = {
    action: '/api/workshop-signup', style: {},
    elements: { email: { value: 'jane@example.com', addEventListener() {} }, _honey: { value: '' } },
    parentElement: { querySelector() { return success; } },
    querySelector(selector) {
      return selector === '.course-cta' ? button : selector === '.turnstile-slot' ? slot : status;
    }, addEventListener(name, handler) { events[name] = handler; },
  };
  let respond;
  const request = new Promise(resolve => { respond = resolve; });
  const window = { turnstile: {
    render(element, options) { assert.equal(element, slot); widgetOptions = options; return 'widget-1'; },
    reset(id) { assert.equal(id, 'widget-1'); resets++; },
  } };
  vm.runInNewContext(script, {
    document: { querySelectorAll() { return [form]; } },
    window, fetch(url, init) { requests.push({ url, init }); return request; }, trackWorkshopEvent() {},
    alert(message) { alerts.push(message); },
  });
  window.onWorkshopTurnstileLoad();
  return { button, success, form, attrs, alerts, status, requests, respond, widgetOptions,
    get resets() { return resets; },
    verify() { widgetOptions.callback('browser-test-token'); },
    scriptError() { window.onWorkshopTurnstileError(); },
    submit() { events.submit({ preventDefault() {} }); } };
}

test('form immediately shows saving and waits for server success before thanking the visitor', async () => {
  const f = formFixture();
  f.verify();
  f.submit();
  assert.equal(f.button.disabled, true);
  assert.equal(f.button.textContent, 'Saving your spot…');
  assert.equal(f.attrs['aria-busy'], 'true');
  assert.equal(f.success.shown, false);
  f.respond({ ok: true, json: async () => ({ ok: true }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.success.shown, true);
  assert.equal(f.form.style.display, 'none');
  assert.equal(f.attrs['aria-busy'], undefined);
});

test('failed signup restores the button and keeps the form available to retry', async () => {
  const f = formFixture();
  f.verify();
  f.submit();
  f.respond({ ok: false, json: async () => ({ error: 'Please try again.' }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.success.shown, false);
  assert.equal(f.button.disabled, true, 'a failed request needs a fresh token');
  assert.equal(f.resets, 1);
  assert.equal(f.button.textContent, 'Save my spot');
  assert.equal(f.attrs['aria-busy'], undefined);
  assert.equal(f.alerts[0], 'Please try again.');
  f.verify();
  assert.equal(f.button.disabled, false);
});

test('missing, malformed and oversized bot tokens never reach the database or email', async () => {
  for (const token of [undefined, '', {}, 42, 'x'.repeat(2049)]) {
    const f = fixture();
    assert.equal((await f.request('jane@example.com', { turnstileToken: token })).code, 400);
    assert.equal(f.verifications.length, 0);
    assert.equal(f.queries.length, 0);
    assert.equal(f.sent.length, 0);
  }
});

test('missing bot-check configuration refuses signup instead of silently disabling protection', async () => {
  const f = fixture({ missingSecret: true });
  assert.equal((await f.request()).code, 503);
  assert.equal(f.queries.length, 0);
  assert.equal(f.sent.length, 0);
});

test('failed, expired, replayed, wrong-host and wrong-action tokens cannot save signups', async () => {
  for (const options of [
    { verification: { success: false, 'error-codes': ['timeout-or-duplicate'] } },
    { verification: { success: true, hostname: 'attacker.example', action: 'workshop_signup' } },
    { verification: { success: true, hostname: 'www.tamara.rocks', action: 'contact' } },
    { verification: { success: true } },
    { verificationHttpOk: false },
    { verificationError: true },
  ]) {
    const f = fixture(options);
    assert.equal((await f.request()).code, 400);
    assert.equal(f.queries.length, 0);
    assert.equal(f.sent.length, 0);
  }
});

test('valid site token is verified with Cloudflare and client IP before normal signup', async () => {
  const f = fixture();
  assert.equal((await f.request()).code, 200);
  const { url, init } = f.verifications[0];
  assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.equal(init.method, 'POST');
  assert.equal(init.body.get('secret'), 'test-turnstile-secret');
  assert.equal(init.body.get('response'), 'valid-test-token');
  assert.equal(init.body.get('remoteip'), '192.0.2.1');
  assert.ok(init.signal);
  await Promise.all(f.pending);
});

test('form cannot submit until verified and sends the token once', () => {
  const f = formFixture();
  assert.equal(f.button.disabled, true);
  f.submit();
  assert.equal(f.requests.length, 0);
  f.verify();
  assert.equal(f.button.disabled, false);
  assert.equal(f.widgetOptions.action, 'workshop_signup');
  f.submit();
  f.submit();
  assert.equal(f.requests.length, 1);
  assert.equal(JSON.parse(f.requests[0].init.body).turnstileToken, 'browser-test-token');
});

test('expired tokens disable submission while the widget refreshes', () => {
  const f = formFixture();
  f.verify();
  f.widgetOptions['expired-callback']();
  f.submit();
  assert.equal(f.requests.length, 0);
  assert.equal(f.button.disabled, true);
  f.verify();
  assert.equal(f.button.disabled, false);
});

test('widget and script failures show a recovery path and keep submission disabled', () => {
  for (const fail of [f => f.widgetOptions['error-callback'](), f => f.scriptError()]) {
    const f = formFixture();
    fail(f);
    assert.equal(f.button.disabled, true);
    assert.match(f.status.textContent, /refresh.*tamara@nosastra.co/);
  }
});
