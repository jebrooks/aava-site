import test from 'node:test';
import assert from 'node:assert/strict';
import { handleNewsletterSignup } from '../src/lib/newsletter.ts';

const input = { email: 'guest@example.com', company: '', submissionId: '12345678-1234-4123-8123-123456789abc' };
const request = (body = input, headers = {}) => new Request('https://example.com/api/newsletter', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com', ...headers },
  body: JSON.stringify(body),
});
const fixture = () => {
  const sent = [];
  const options = {
    apiKey: 'private-test-secret', from: 'Website <website@mail.example.com>', to: 'owner@example.com', allow: () => true,
    fetch: async (url, init) => {
      sent.push({ url, init, payload: JSON.parse(init.body) });
      return Response.json({ id: 'email-123' });
    },
  };
  return { options, sent };
};

test('signups send one plain-text email only to the configured business inbox', async () => {
  const { options, sent } = fixture();
  const response = await handleNewsletterSignup(request({ ...input, email: ' guest@example.com ', to: 'other@example.com', from: 'other@example.com' }), options);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://api.resend.com/emails');
  assert.deepEqual(sent[0].payload.to, ['owner@example.com']);
  assert.equal(sent[0].payload.from, options.from);
  assert.equal(sent[0].payload.reply_to, input.email);
  assert.equal(sent[0].payload.subject, 'New All ABoard VA email signup');
  assert.match(sent[0].payload.text, /Email: guest@example\.com/);
  assert.equal(sent[0].payload.html, undefined);
  assert.equal(sent[0].init.headers['Idempotency-Key'], `newsletter/${input.submissionId}`);
});

test('rejects invalid addresses and submission IDs before sending', async () => {
  for (const changes of [
    { email: '' }, { email: 'invalid' }, { email: 'guest@example.com\r\nBcc: other@example.com' },
    { email: 'guest\x00@example.com' }, { email: 'a'.repeat(255) + '@example.com' }, { email: { value: input.email } },
    { submissionId: 'arbitrary' }, { submissionId: 123 },
  ]) {
    const { options, sent } = fixture();
    assert.equal((await handleNewsletterSignup(request({ ...input, ...changes }), options)).status, 400);
    assert.equal(sent.length, 0);
  }
});

test('cross-origin, throttled, and honeypot submissions never send email', async () => {
  const { options, sent } = fixture();
  assert.equal((await handleNewsletterSignup(request(input, { Origin: 'https://elsewhere.com' }), options)).status, 403);
  assert.equal((await handleNewsletterSignup(request(), { ...options, allow: () => false })).status, 429);
  assert.deepEqual(await (await handleNewsletterSignup(request({ ...input, company: 'Bot' }), options)).json(), { ok: true });
  assert.equal(sent.length, 0);
});

test('malformed, oversized, and unsupported requests are rejected without sending', async () => {
  const { options, sent } = fixture();
  for (const body of ['{', 'null', '[]', '"text"']) {
    const req = new Request('https://example.com/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal((await handleNewsletterSignup(req, options)).status, 400);
  }
  assert.equal((await handleNewsletterSignup(request(input, { 'Content-Type': 'text/plain' }), options)).status, 415);
  assert.equal((await handleNewsletterSignup(request(input, { 'Content-Length': '4097' }), options)).status, 413);
  assert.equal((await handleNewsletterSignup(request({ ...input, ignored: 'x'.repeat(4097) }), options)).status, 413);
  assert.equal(sent.length, 0);
});

test('missing configuration and provider failures do not report success or expose private details', async () => {
  const { options, sent } = fixture();
  for (const changes of [{ apiKey: '' }, { from: '' }]) {
    assert.equal((await handleNewsletterSignup(request(), { ...options, ...changes })).status, 503);
  }
  assert.equal(sent.length, 0);
  for (const send of [
    async () => Response.json({ error: 'private-provider-detail' }, { status: 422 }),
    async () => { throw new Error('private-test-secret'); },
    async () => Response.json({}),
    async () => new Response('invalid JSON'),
  ]) {
    const response = await handleNewsletterSignup(request(), { ...options, fetch: send });
    assert.equal(response.status, 502);
    const body = await response.text();
    assert.match(body, /couldn’t send/);
    assert.doesNotMatch(body, /private-|guest@example/);
  }
});

test('native HTML signup redirects after acceptance without putting the address in the URL', async () => {
  const { options, sent } = fixture();
  const req = new Request('https://example.com/api/newsletter', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://example.com' },
    body: new URLSearchParams({ email: input.email, company: '' }),
  });
  const response = await handleNewsletterSignup(req, options);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/?newsletter=sent#site-footer');
  assert.equal(sent.length, 1);
  assert.match(sent[0].init.headers['Idempotency-Key'], /^newsletter\/[0-9a-f-]{36}$/);
});
