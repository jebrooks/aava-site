import { randomUUID } from 'node:crypto';

const failureMessage = 'We couldn’t send your signup. Please try again or email info.allaboardva@gmail.com.';

class SignupError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

interface SignupOptions {
  apiKey?: string;
  from?: string;
  to: string;
  allow: () => boolean;
  fetch?: typeof fetch;
}

// Signups are emailed only. This handler never creates a subscriber or customer record.
export async function handleNewsletterSignup(request: Request, options: SignupOptions): Promise<Response> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
  const contentType = request.headers.get('content-type') || '';
  const isForm = contentType.includes('application/x-www-form-urlencoded');
  const success = () => isForm
    ? new Response(null, { status: 303, headers: { Location: '/?newsletter=sent#site-footer', 'Cache-Control': 'no-store' } })
    : json({ ok: true });

  try {
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin)
      throw new SignupError('Please submit the signup from this website.', 403);
    if (!options.allow()) throw new SignupError('Please wait a few minutes before trying again.', 429);
    if (!isForm && !contentType.includes('application/json'))
      throw new SignupError('Unsupported signup submission.', 415);
    if (Number(request.headers.get('content-length') || 0) > 4096)
      throw new SignupError('Your signup is too long.', 413);
    const raw = await request.text();
    if (raw.length > 4096) throw new SignupError('Your signup is too long.', 413);
    let input: Record<string, unknown>;
    try {
      input = isForm ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw);
    } catch { throw new SignupError('Please check your email address and try again.'); }
    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new SignupError('Please check your email address and try again.');
    if (typeof input.company === 'string' && input.company.trim()) return success();

    const email = typeof input.email === 'string' ? input.email.trim() : '';
    if (!email || email.length > 254 || !/^[^\s@<>\x00]+@[^\s@<>\x00]+\.[^\s@<>\x00]+$/.test(email))
      throw new SignupError('Please enter a valid email address.');
    const submissionId = input.submissionId === undefined ? randomUUID() : input.submissionId;
    if (typeof submissionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submissionId))
      throw new SignupError('Please reload the page and try again.');
    if (!options.apiKey?.trim() || !options.from?.trim()) throw new SignupError(failureMessage, 503);

    try {
      const response = await (options.fetch || fetch)('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${options.apiKey.trim()}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `newsletter/${submissionId}`,
        },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          from: options.from.trim(),
          to: [options.to],
          reply_to: email,
          subject: 'New All ABoard VA email signup',
          text: [
            'New email signup from the All ABoard VA website footer.',
            '',
            `Email: ${email}`,
            '',
            'The visitor requested occasional All ABoard VA email updates.',
          ].join('\n'),
        }),
      });
      const result = await response.json().catch(() => null) as { id?: string } | null;
      if (!response.ok || !result?.id) throw new Error('Email provider did not accept the signup.');
    } catch {
      // Do not expose subscriber addresses, provider responses, or credentials in logs/errors.
      throw new SignupError(failureMessage, 502);
    }
    return success();
  } catch (error) {
    return json({ error: error instanceof SignupError ? error.message : failureMessage }, error instanceof SignupError ? error.status : 500);
  }
}
