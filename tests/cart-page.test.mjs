import test from 'node:test';
import assert from 'node:assert/strict';
import { cartPageState, deliveryCheckoutPrompt, quantityPreview } from '../src/lib/cart-page.ts';
import { createDeliveryZipCheck, deliveryZip, initialDeliveryZip, rememberMenuZip } from '../src/lib/delivery-zip.ts';

test('a selected time prompts only for the missing ZIP until the window can be saved', () => {
  for (const editingSavedWindow of [false, true]) {
    const selection = { timeSelected: true, editingSavedWindow };
    assert.equal(deliveryCheckoutPrompt({ ...selection, validZip: false }), 'Enter your delivery ZIP code before checkout.');
    assert.equal(deliveryCheckoutPrompt({ ...selection, validZip: true }), '');
  }
});

test('resetting the time restores the window prompt and preserves the saved-window option', () => {
  const selection = { timeSelected: false, editingSavedWindow: false };
  assert.equal(deliveryCheckoutPrompt({ ...selection, validZip: false }), 'Enter your delivery ZIP code and choose a delivery window before checkout.');
  assert.equal(deliveryCheckoutPrompt({ ...selection, validZip: true }), 'Choose a delivery window before checkout.');
  assert.match(deliveryCheckoutPrompt({ ...selection, validZip: true, editingSavedWindow: true }), /keep your saved window/i);
});

test('ZIP feedback waits for five digits and ignores stale responses after edits', async () => {
  const message = { textContent: '' };
  const call = { hidden: true };
  const output = { querySelector: selector => selector === '[data-result]' ? message : call };
  const requests = [];
  const checker = createDeliveryZipCheck(output, 'cart', (url, { signal }) => new Promise(resolve => {
    requests.push({ url, signal, reply: data => resolve(Response.json(data)) });
  }));
  for (const zip of ['', '2', '22', '222', '2220']) await checker.check(zip);
  assert.equal(requests.length, 0);
  assert.equal(message.textContent, '');

  const first = checker.check('55555');
  assert.equal(requests.length, 1);
  const second = checker.check('22205');
  assert.equal(requests[0].signal.aborted, true);
  requests[1].reply({ eligible: true, hasTimes: true });
  assert.equal(await second, 'available');
  requests[0].reply({ eligible: false, hasTimes: false });
  assert.equal(await first, undefined);
  assert.equal(message.textContent, 'Yes, we deliver to 22205!');
  assert.equal(call.hidden, true);

  const outside = checker.check('55555');
  requests[2].reply({ eligible: false, hasTimes: false });
  assert.equal(await outside, 'outside');
  assert.equal(message.textContent, '55555 is outside our online delivery area.');
  assert.equal(call.hidden, false);
  await checker.check('5555');
  assert.equal(message.textContent, '');
  assert.equal(call.hidden, true);
  assert.equal(requests.length, 3);
});

test('the menu includes the reminder to choose a delivery time in the cart', async () => {
  const message = { textContent: '' };
  const call = { hidden: true };
  const output = { querySelector: selector => selector === '[data-result]' ? message : call };
  const checker = createDeliveryZipCheck(output, 'menu', async () => Response.json({ eligible: true, hasTimes: true }));
  await checker.check('22205');
  assert.equal(message.textContent, 'Yes, we deliver to 22205! Choose your delivery date and time in the cart.');
  assert.equal(call.hidden, true);
});

test('a tab remembers the menu ZIP without overriding saved or manually entered delivery details', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  });
  const values = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  } });
  assert.equal(initialDeliveryZip(''), '');
  rememberMenuZip(' 22205-1234 ');
  assert.equal(initialDeliveryZip(''), '22205-1234');
  assert.equal(initialDeliveryZip('22201'), '22201');
  assert.equal(initialDeliveryZip('22201', '22203'), '22203');
  for (const invalid of ['', '222', '222051', '22205-12', '22205abc']) {
    rememberMenuZip('22205');
    assert.equal(initialDeliveryZip(''), '22205');
    assert.equal(deliveryZip(invalid), '');
    rememberMenuZip(invalid);
    assert.equal(initialDeliveryZip(''), '');
  }
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('Blocked'); } });
  assert.doesNotThrow(() => rememberMenuZip('22205'));
  assert.equal(initialDeliveryZip(''), '');
  assert.equal(initialDeliveryZip('', '22201'), '22201');
});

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
