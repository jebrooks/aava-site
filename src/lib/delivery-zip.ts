const MENU_ZIP = 'aava-menu-delivery-zip';

export function deliveryZip(value: string) {
  const zip = value.trim();
  return /^\d{5}(?:-\d{4})?$/.test(zip) ? zip : '';
}

// A tab-local hint only. The cart still validates the ZIP when saving a window.
export function rememberMenuZip(value: string) {
  const zip = deliveryZip(value);
  try {
    if (zip) sessionStorage.setItem(MENU_ZIP, zip);
    else sessionStorage.removeItem(MENU_ZIP);
  } catch {
    // Delivery checks still work when the browser blocks storage.
  }
}

export function initialDeliveryZip(existing: string, saved?: string) {
  if (saved || existing) return saved || existing;
  try {
    return deliveryZip(sessionStorage.getItem(MENU_ZIP) || '');
  } catch {
    return '';
  }
}

export async function checkDeliveryZip(zip: string, signal: AbortSignal, fetcher = fetch) {
  const area = deliveryZip(zip).slice(0, 5);
  if (!area) throw new Error('Invalid ZIP code');
  const response = await fetcher(`/api/delivery/availability?zip=${area}&summary=1`, { signal });
  const data = await response.json();
  if (!response.ok || typeof data?.eligible !== 'boolean' || typeof data.hasTimes !== 'boolean') {
    throw new Error('Delivery lookup unavailable');
  }
  if (!data.eligible) return 'outside';
  return data.hasTimes ? 'available' : 'no-times';
}

export function createDeliveryZipCheck(output: HTMLElement, page: 'menu' | 'cart', fetcher = fetch) {
  const message = output.querySelector<HTMLElement>('[data-result]')!;
  const call = output.querySelector<HTMLElement>('[data-call]')!;
  let pending: AbortController | undefined;

  function clear(text = '') {
    pending?.abort();
    pending = undefined;
    message.textContent = text;
    call.hidden = true;
  }

  async function check(value: string) {
    clear();
    const zip = deliveryZip(value);
    if (!zip) return;

    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), 12_000);
    message.textContent = 'Checking delivery…';
    try {
      const status = await checkDeliveryZip(zip, request.signal, fetcher);
      if (pending !== request) return;
      call.hidden = status === 'available';
      if (status === 'outside') {
        message.textContent = `${zip} is outside our online delivery area.`;
      } else if (status === 'no-times') {
        message.textContent = `We deliver to ${zip}, but no delivery times are available right now.`;
      } else {
        const reminder = page === 'menu' ? ' Choose your delivery date and time in the cart.' : '';
        message.textContent = `Yes, we deliver to ${zip}!${reminder}`;
      }
      return status;
    } catch {
      if (pending !== request) return;
      message.textContent = 'We couldn’t check delivery right now. Please try again.';
      call.hidden = false;
      return 'error' as const;
    } finally {
      clearTimeout(timeout);
      if (pending === request) pending = undefined;
    }
  }

  return { check, clear };
}
