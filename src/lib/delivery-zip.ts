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
