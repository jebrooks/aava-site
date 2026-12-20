import type { APIRoute } from 'astro';
import { handleNewsletterSignup } from '../../lib/newsletter';
import { allowRequest } from '../../lib/rate-limit';
import { site } from '../../data/site';

export const prerender = false;

export const POST: APIRoute = ({ request, clientAddress }) => handleNewsletterSignup(request, {
  apiKey: import.meta.env.RESEND_API_KEY || process.env.RESEND_API_KEY,
  from: import.meta.env.CONTACT_EMAIL_FROM || process.env.CONTACT_EMAIL_FROM,
  to: site.email,
  allow: () => allowRequest(`newsletter:${clientAddress}`, 5),
});
