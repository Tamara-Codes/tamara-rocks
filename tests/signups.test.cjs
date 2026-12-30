const assert = require('node:assert/strict');
const Module = require('node:module');
const { test, beforeEach } = require('node:test');

// Stands in for Neon: records each statement and answers from a queue.
let queries = [];
let answers = [];
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name !== '@neondatabase/serverless') return load.call(this, name, ...rest);
  return { neon: () => async (strings, ...values) => { queries.push({ text: strings.join('?'), values }); return answers.shift() || []; } };
};

const subscribe = require('../api/subscribe.js');
const subscription = require('../api/subscription.js');
const signups = require('../api/_signups.js');
const ID = '11111111-2222-3333-4444-555555555555';
let sent = [];

beforeEach(() => {
  queries = []; answers = []; sent = [];
  process.env.DATABASE_URL = 'postgres://test';
  process.env.RESEND_API_KEY = 'test-key';
  delete process.env.RESEND_SEGMENT_ID;
  delete process.env.TURNSTILE_SITE_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  global.fetch = async (url, options) => { sent.push({ url, body: JSON.parse(options.body) }); return new Response('{}'); };
});

function response() {
  return {
    headers: {}, statusCode: 200, body: '',
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end(body) { this.body = body; return this; }
  };
}
async function post(body, headers = { 'content-type': 'application/json' }) {
  const res = response();
  await subscribe({ method: 'POST', headers, body }, res);
  return res;
}
async function open(method, url) {
  const res = response();
  await subscription({ method, url }, res);
  return res;
}
const rate = (hits = 1) => [[], [{ hits }]]; // cleanup, then the counter

test('rejects a bad address, list or method without touching the database', async () => {
  assert.equal((await post({ list: 'newsletter', email: 'nope' })).statusCode, 400);
  assert.equal((await post({ list: '__proto__', email: 'a@b.co' })).statusCode, 400);
  const res = response();
  await subscribe({ method: 'PUT', headers: {} }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(queries.length, 0);
});

test('a filled hidden field is accepted and ignored', async () => {
  assert.equal((await post({ list: 'book', email: 'a@b.co', _honey: 'x' })).statusCode, 200);
  assert.equal(queries.length + sent.length, 0);
});

test('newsletter signup is active at once and gets a welcome email', async () => {
  answers = [...rate(), [{ id: ID }], [{ id: ID }]];
  const res = await post({ list: 'newsletter', email: ' A@B.co ', source: 'homepage' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(queries[2].values, ['newsletter', 'a@b.co', 'homepage']);
  assert.match(queries[2].text, /'active'/);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].body.to, 'codewithtamara@gmail.com');
  assert.equal(sent[0].body.subject, 'New newsletter subscriber');
  assert.match(sent[0].body.text, /a@b\.co/);
  assert.equal(sent[0].body.headers, undefined);
  assert.equal(sent[1].body.to, 'a@b.co');
  assert.doesNotMatch(sent[1].body.text, /action=confirm/);
  assert.match(sent[1].body.headers['List-Unsubscribe'], /action=unsubscribe/);
});

test('waitlist signup is kept separate', async () => {
  answers = [...rate(), [{ id: ID }], [], [{ id: ID }]];
  await post({ list: 'book', email: 'a@b.co', source: 'book-page', edition: 'paperback' });
  assert.deepEqual(queries[2].values, ['book', 'a@b.co', 'book-page']);
  assert.deepEqual(queries[3].values, ['paperback', 'book', 'a@b.co']);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].body.to, 'codewithtamara@gmail.com');
  assert.equal(sent[0].body.subject, 'New book reservation');
  assert.match(sent[0].body.text, /Edition: paperback/);
  assert.match(sent[1].body.text, /14\.90 \+ shipping/);
  assert.match(sent[1].body.text, /does not subscribe you to my newsletter/);
});

test('a reservation needs a known edition', async () => {
  for (const edition of [undefined, 'hardback', '__proto__']) {
    assert.equal((await post({ list: 'book', email: 'a@b.co', edition })).statusCode, 400);
  }
  assert.equal(queries.length + sent.length, 0);
});

test('a duplicate sends nothing', async () => {
  answers = [...rate(), [], [], []];
  assert.equal((await post({ list: 'book', email: 'a@b.co', edition: 'ebook' })).statusCode, 200);
  assert.equal(sent.length, 0);
});

test('a posted HTML form is turned away', async () => {
  const res = await post({ list: 'book', email: 'a@b.co', edition: 'ebook' }, { 'content-type': 'application/x-www-form-urlencoded' });
  assert.equal(res.statusCode, 415);
  assert.equal(queries.length + sent.length, 0);
});

test('with Turnstile on, a signup needs a token Cloudflare accepts', async () => {
  process.env.TURNSTILE_SITE_KEY = 'site';
  process.env.TURNSTILE_SECRET_KEY = 'secret';
  const config = response();
  await subscribe({ method: 'GET', headers: {} }, config);
  assert.deepEqual(config.body, { turnstile: 'site' });

  const signup = { list: 'book', email: 'a@b.co', edition: 'ebook' };
  assert.equal((await post(signup)).statusCode, 400);
  global.fetch = async () => new Response('{"success":false}');
  assert.equal((await post({ ...signup, 'cf-turnstile-response': 'bad' })).statusCode, 400);
  assert.equal(queries.length, 0);

  global.fetch = async url => new Response(url.includes('siteverify') ? '{"success":true}' : '{}');
  answers = [...rate(), [], [{ id: ID }]];
  assert.equal((await post({ ...signup, 'cf-turnstile-response': 'good' })).statusCode, 200);
});

test('too many attempts are refused', async () => {
  answers = rate(6);
  assert.equal((await post({ list: 'book', email: 'a@b.co', edition: 'ebook' })).statusCode, 429);
  assert.equal(sent.length, 0);
});

test('a failed welcome email keeps the signup and can be sent next time', async () => {
  answers = [...rate(), [], [{ id: ID }]];
  global.fetch = async () => new Response('down', { status: 500 });
  assert.equal((await post({ list: 'newsletter', email: 'a@b.co' })).statusCode, 200);
  assert.match(queries.at(-1).text, /last_email_at = NULL/);
});

test('a failed owner notification does not prevent the welcome email', async () => {
  answers = [...rate(), [{ id: ID }], [{ id: ID }]];
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    sent.push(body);
    return body.to === 'codewithtamara@gmail.com' ? new Response('down', { status: 500 }) : new Response('{}');
  };
  assert.equal((await post({ list: 'newsletter', email: 'a@b.co' })).statusCode, 200);
  assert.deepEqual(sent.map(email => email.to), ['codewithtamara@gmail.com', 'a@b.co']);
});

test('retrying a previously failed welcome email does not alert the owner again', async () => {
  answers = [...rate(), [], [{ id: ID }]];
  assert.equal((await post({ list: 'newsletter', email: 'a@b.co' })).statusCode, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.to, 'a@b.co');
});

test('missing configuration answers 503', async () => {
  delete process.env.RESEND_API_KEY;
  assert.equal((await post({ list: 'book', email: 'a@b.co', edition: 'ebook' })).statusCode, 503);
});

test('opening an email link changes nothing, pressing the button does', async () => {
  const url = new URL(signups.link('unsubscribe', ID));
  const path = url.pathname + url.search;
  assert.match((await open('GET', path)).body, /<form method="post"/);
  assert.equal(queries.length, 0);
  answers = [[{ email: 'a@b.co', list: 'newsletter' }]];
  assert.equal((await open('POST', path)).statusCode, 200);
  assert.match(queries[0].text, /status = 'unsubscribed'/);
});

test('a link cannot be forged or reused for another action', async () => {
  const good = signups.link('unsubscribe', ID);
  for (const bad of [good.replace(/sig=.*/, 'sig=x'), good.replace(ID, ID.replace('1', '9'))]) {
    const url = new URL(bad);
    assert.equal((await open('POST', url.pathname + url.search)).statusCode, 400);
  }
  assert.equal(queries.length, 0);
});
