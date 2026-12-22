const test = require('node:test');
const assert = require('node:assert');
const contact = require('../api/contact.js');

const valid = { name: 'Ana', email: 'ana@example.com', business: 'Shop', message: 'Hello <b>there</b>' };

async function call(body, { method = 'POST', resendStatus = 200, key = 'test-key' } = {}) {
  const sent = [];
  const realFetch = global.fetch;
  const realError = console.error;
  const realKey = process.env.RESEND_API_KEY;
  global.fetch = async (url, options) => {
    sent.push({ url, payload: JSON.parse(options.body) });
    return { ok: resendStatus < 300, status: resendStatus, text: async () => 'nope' };
  };
  console.error = () => {};
  process.env.RESEND_API_KEY = key;
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  try {
    await contact({ method, body }, res);
  } finally {
    global.fetch = realFetch;
    console.error = realError;
    if (realKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = realKey;
  }
  return { res, sent };
}

test('sends a plain-text email that replies to the visitor', async () => {
  const { res, sent } = await call(valid);
  assert.equal(res.code, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.reply_to, 'ana@example.com');
  assert.match(sent[0].payload.text, /Hello <b>there<\/b>/);
  assert.equal(sent[0].payload.html, undefined);
});

test('honeypot submissions send nothing', async () => {
  const { res, sent } = await call({ ...valid, _honey: 'bot' });
  assert.equal(res.code, 200);
  assert.equal(sent.length, 0);
});

test('rejects missing, oversized and invalid input', async () => {
  for (const body of [undefined, { ...valid, message: ' ' }, { ...valid, message: 'x'.repeat(5001) }, { ...valid, email: 'nope' }]) {
    const { res, sent } = await call(body);
    assert.equal(res.code, 400);
    assert.equal(sent.length, 0);
  }
});

test('reports failures instead of pretending success', async () => {
  assert.equal((await call(valid, { resendStatus: 403 })).res.code, 502);
  assert.equal((await call(valid, { key: '' })).res.code, 503);
  assert.equal((await call(valid, { method: 'GET' })).res.code, 405);
});

test('a session request needs no business and has its own subject', async () => {
  const { res, sent } = await call({ name: 'Ana', email: 'ana@example.com', message: 'Help', topic: 'session' });
  assert.equal(res.code, 200);
  assert.equal(sent[0].payload.subject, 'Session request from tamara.rocks');
  assert.doesNotMatch(sent[0].payload.text, /Business:/);
});

test('a project enquiry has its own subject', async () => {
  const { res, sent } = await call({ name: 'Ana', email: 'ana@example.com', message: 'Build', topic: 'project' });
  assert.equal(res.code, 200);
  assert.equal(sent[0].payload.subject, 'Project enquiry from tamara.rocks');
});

test('project details are included only for project enquiries', async () => {
  const body = { name: 'Ana', email: 'ana@example.com', message: 'Build', company: 'Acme' };
  const project = (await call({ ...body, topic: 'project' })).sent[0].payload.text;
  assert.match(project, /Company: Acme\n\nBuild/);
  assert.doesNotMatch((await call({ ...body, topic: 'session' })).sent[0].payload.text, /Acme/);
});
