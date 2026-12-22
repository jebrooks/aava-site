import test from 'node:test';
import assert from 'node:assert/strict';
import { cartPageState, quantityPreview } from '../src/lib/cart-page.ts';

const usd = amount => ({ amount, currencyCode: 'USD' });
function fixture() {
  return {
    attributes: [],
    lines: { nodes: [
      { quantity: 2, cost: { totalAmount: usd('70.50') },
        merchandise: { price: usd('35.25'), requiresShipping: true, product: { handle: 'board' } } },
      { quantity: 1, cost: { totalAmount: usd('50.00') },
        merchandise: { price: usd('50.00'), requiresShipping: false, product: { handle: 'gift' } } },
    ] },
    cost: { subtotalAmount: usd('120.50'), totalAmount: usd('120.50') },
  };
}

test('a line edit preserves an open calendar before and after saving a window', () => {
  const cart = fixture();
  assert.equal(cartPageState(cart, 'load').delivery, 'calendar');
  assert.equal(cartPageState(cart, 'line').delivery, 'preserve');
  assert.equal(cartPageState(cart, 'line').checkoutDisabled, true);
  cart.attributes = [
    { key: 'Delivery ZIP', value: '22205' }, { key: 'Delivery date', value: '2027-01-09' },
    { key: 'Delivery window', value: '1–3 PM' }, { key: 'Delivery slot key', value: '2027-01-09:13:00' },
  ];
  assert.equal(cartPageState(cart, 'delivery').delivery, 'editing');
  assert.equal(cartPageState(cart, 'load').delivery, 'summary');
  assert.equal(cartPageState(cart, 'line').delivery, 'preserve');
  assert.equal(cartPageState(cart, 'line').checkoutDisabled, false);
  assert.equal(cartPageState(cart, 'checkout').checkoutDisabled, true);
});

test('removing the last board hides delivery, and only an empty cart blocks gift checkout', () => {
  const cart = fixture();
  cart.lines.nodes.shift();
  assert.equal(cartPageState(cart, 'line').delivery, 'hidden');
  assert.equal(cartPageState(cart, 'line').checkoutDisabled, false);
  cart.lines.nodes.pop();
  assert.equal(cartPageState(cart, 'line').delivery, 'hidden');
  assert.equal(cartPageState(cart, 'line').checkoutDisabled, true);
});

test('rapid edits preview each price from the confirmed cart without changing other items', () => {
  const cart = fixture();
  const original = structuredClone(cart);
  const [board] = cart.lines.nodes;
  for (const [quantity, line, total] of [[3, '105.75', '155.75'], [1, '35.25', '85.25'], [0, '0.00', '50.00']]) {
    assert.deepEqual(quantityPreview(cart, board, quantity), {
      lineTotal: usd(line), subtotalAmount: usd(total), totalAmount: usd(total),
    });
  }
  assert.deepEqual(cart, original);
});

test('incomplete or invalid edits and discounted prices keep confirmed amounts until Shopify responds', () => {
  const cart = fixture();
  const [board] = cart.lines.nodes;
  const confirmed = () => ({ lineTotal: board.cost.totalAmount, ...cart.cost });
  for (const quantity of [NaN, -1, 1.5, 51, board.quantity]) {
    assert.deepEqual(quantityPreview(cart, board, quantity), confirmed());
  }
  cart.cost.totalAmount = usd('118.00');
  assert.deepEqual(quantityPreview(cart, board, 3), confirmed());
  cart.cost.totalAmount = cart.cost.subtotalAmount;
  board.cost.totalAmount = usd('68.00');
  assert.deepEqual(quantityPreview(cart, board, 3), confirmed());
});
