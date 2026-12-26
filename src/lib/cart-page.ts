import type { CartLine, Money, ShopifyCart } from './shopify/types';

export type CartUpdate = 'load' | 'line' | 'delivery' | 'checkout';

export function deliveryCheckoutPrompt({ timeSelected, validZip, editingSavedWindow }: {
  timeSelected: boolean;
  validZip: boolean;
  editingSavedWindow: boolean;
}) {
  if (timeSelected) return validZip ? '' : 'Enter your delivery ZIP code before checkout.';
  if (editingSavedWindow) return 'Choose a delivery window or keep your saved window before checkout.';
  return validZip
    ? 'Choose a delivery window before checkout.'
    : 'Enter your delivery ZIP code and choose a delivery window before checkout.';
}

export function cartPageState(cart: ShopifyCart, update: CartUpdate) {
  const lines = cart.lines.nodes.filter(line => !line.merchandise.product.handle.startsWith('delivery-slot-'));
  const needsDelivery = lines.some(line => line.merchandise.requiresShipping);
  const attrs = Object.fromEntries(cart.attributes.map(attribute => [attribute.key, attribute.value]));
  const hasSavedWindow = Boolean(attrs['Delivery ZIP'] && attrs['Delivery slot key'] && attrs['Delivery date'] && attrs['Delivery window']);
  // Quantity changes don't affect scheduling. Preserve the current editor or
  // summary unless the last physical item was removed.
  const delivery = !needsDelivery ? 'hidden'
    : update === 'line' ? 'preserve'
    : update === 'delivery' ? 'editing'
    : hasSavedWindow ? 'summary' : 'calendar';
  const checkoutDisabled = update === 'checkout' || !lines.length || (needsDelivery && !hasSavedWindow);
  return { lines, attrs, delivery, needsDelivery, hasSavedWindow, checkoutDisabled } as const;
}

// Only preview straightforward prices. Shopify recalculates discounts and
// supplies the final amounts when the edit is saved.
export function quantityPreview(cart: ShopifyCart, line: CartLine, quantity: number) {
  const unit = line.merchandise.price;
  const lineTotal = line.cost.totalAmount;
  const { subtotalAmount, totalAmount } = cart.cost;
  const confirmed = { lineTotal, subtotalAmount, totalAmount };
  if (quantity === line.quantity || !Number.isInteger(quantity) || quantity < 0 || quantity > 50) return confirmed;
  if ([unit, lineTotal, subtotalAmount, totalAmount].some(price => price.currencyCode !== 'USD')) return confirmed;
  const cents = (price: Money) => Math.round(Number(price.amount) * 100);
  if (cents(unit) * line.quantity !== cents(lineTotal) || cents(subtotalAmount) !== cents(totalAmount)) return confirmed;
  const delta = cents(unit) * (quantity - line.quantity);
  const adjusted = (price: Money) => ({ ...price, amount: ((cents(price) + delta) / 100).toFixed(2) });
  return { lineTotal: adjusted(lineTotal), subtotalAmount: adjusted(subtotalAmount), totalAmount: adjusted(totalAmount) };
}
