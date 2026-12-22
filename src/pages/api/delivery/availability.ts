import type { APIRoute } from 'astro';
import { apiError, json } from '../../../lib/http';
import { allowRequest } from '../../../lib/rate-limit';
import { ShopifyApiError } from '../../../lib/shopify/client';
import { getAvailableDeliverySlots, getDeliveryCalendar } from '../../../lib/shopify/schedule';

export const prerender = false;

export const GET: APIRoute = async ({ url, request }) => {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (!allowRequest(`delivery:${ip}`, 60, 60 * 1000)) {
      throw new ShopifyApiError('Too many availability requests.', 429);
    }
    if (url.searchParams.get('calendar') === '1') return json(await getDeliveryCalendar());
    const availability = await getAvailableDeliverySlots(url.searchParams.get('zip') || '');
    // ZIP checks only need coverage and whether any times are open.
    if (url.searchParams.get('summary') === '1') {
      return json({ eligible: availability.eligible, hasTimes: availability.slots.some(slot => slot.available) });
    }
    return json(availability);
  } catch (error) {
    return apiError(error);
  }
};
