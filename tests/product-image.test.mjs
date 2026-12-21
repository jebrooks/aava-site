import test from 'node:test';
import assert from 'node:assert/strict';
import { responsiveProductImage, PRODUCT_IMAGE_SIZES, DEFAULT_PRODUCT_IMAGE } from '../src/lib/product-image.ts';

const photo = { url: 'https://cdn.shopify.com/s/files/1/123/files/board.jpg?v=42', width: 2500 };
const entries = image => image.srcset.split(', ').map(entry => {
  const [url, descriptor] = entry.split(' ');
  return { url: new URL(url), width: Number(descriptor.slice(0, -1)) };
});

test('each placement offers bounded CDN widths and preserves image versions', () => {
  for (const [placement, expected, sizes] of [
    ['thumbnail', [120, 240, 360], PRODUCT_IMAGE_SIZES.cart],
    ['card', [240, 400, 600, 800], PRODUCT_IMAGE_SIZES.catalog],
    ['product', [480, 800, 1200, 1600], PRODUCT_IMAGE_SIZES.product],
  ]) {
    const result = responsiveProductImage(photo, placement, sizes);
    assert.deepEqual(entries(result).map(entry => entry.width), expected);
    for (const { url, width } of entries(result)) {
      assert.equal(url.searchParams.get('width'), String(width));
      assert.equal(url.searchParams.get('v'), '42');
      assert.equal(url.pathname, '/s/files/1/123/files/board.jpg');
      assert.equal(url.searchParams.has('height'), false, 'preserve the source aspect ratio');
      assert.equal(url.searchParams.has('format'), false, 'allow CDN format negotiation');
    }
    assert.equal(result.sizes, sizes);
    assert.ok(expected.includes(Number(new URL(result.src).searchParams.get('width'))));
  }
  assert.equal(photo.url.includes('width='), false, 'leave the original metadata unchanged');
});

test('small photos never advertise dimensions beyond their original width', () => {
  for (const [width, expected] of [[613, [240, 400, 600, 613]], [400, [240, 400]], [100, [100]]]) {
    const result = responsiveProductImage({ ...photo, width }, 'card', PRODUCT_IMAGE_SIZES.catalog);
    assert.deepEqual(entries(result).map(entry => entry.width), expected);
  }
});

test('existing width parameters are replaced without losing the version', () => {
  const result = responsiveProductImage({ ...photo, url: photo.url + '&width=2500' }, 'thumbnail', '100px');
  for (const { url } of entries(result)) {
    assert.equal(url.searchParams.getAll('width').length, 1);
    assert.equal(url.searchParams.get('v'), '42');
  }
});

test('missing or invalid dimensions omit potentially inaccurate srcset descriptors', () => {
  for (const width of [null, undefined, 0, -1, NaN, Infinity]) {
    const result = responsiveProductImage({ ...photo, width }, 'thumbnail', '100px');
    assert.equal(result.srcset, undefined);
    assert.ok(Number(new URL(result.src).searchParams.get('width')) <= 360);
  }
});

test('local fallback, external images, and lookalike hosts are passed through', () => {
  for (const url of [DEFAULT_PRODUCT_IMAGE.src, 'https://images.example.com/board.jpg',
    'https://cdn.shopify.com.example.com/board.jpg', 'http://cdn.shopify.com/board.jpg']) {
    assert.deepEqual(responsiveProductImage({ url, width: 2500 }, 'card', '400px'), { src: url });
  }
});
