export const DEFAULT_PRODUCT_IMAGE = {
  src: '/images/default-charcuterie-board.jpg',
  alt: 'Friends sharing a charcuterie board at a celebration',
  width: 751,
  height: 592,
} as const;

const IMAGE_WIDTHS = {
  thumbnail: [120, 240, 360],
  card: [240, 400, 600, 800],
  product: [480, 800, 1200, 1600],
} as const;

// Keep these display-width hints aligned with the layouts in global.css.
export const PRODUCT_IMAGE_SIZES = {
  catalog: '(max-width: 430px) calc(100vw - 2rem), (max-width: 680px) calc((100vw - 2rem) * 0.4), calc((min(100vw - 2.5rem, 1240px) - clamp(2rem, 4.8vw, 3.6rem)) / 3)',
  signature: '(max-width: 430px) calc(100vw - 2rem), (max-width: 680px) calc((100vw - 2rem) * 0.4), (max-width: 1020px) calc((100vw - 2.5rem - clamp(2rem, 4.8vw, 3.6rem)) / 3), calc((min(100vw - 2.5rem, 1240px) - clamp(3rem, 7.2vw, 5.4rem)) / 4)',
  product: '(max-width: 680px) calc(100vw - 2rem), (max-width: 900px) calc(100vw - 2.5rem), calc((min(100vw - 2.5rem, 1240px) - clamp(2rem, 7vw, 7rem)) * 0.525)',
  cart: '(max-width: 680px) 86px, 120px',
  booking: '100px',
} as const;

interface ProductImageSource {
  url: string;
  width?: number | null;
}

/** Request Shopify CDN variants without copying or modifying catalog photos. */
export function responsiveProductImage(
  image: ProductImageSource,
  placement: keyof typeof IMAGE_WIDTHS,
  sizes: string,
): { src: string; srcset?: string; sizes?: string } {
  let url: URL;
  try {
    url = new URL(image.url);
  } catch {
    return { src: image.url };
  }
  // Local fallbacks and images on other providers must retain their own URLs.
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.shopify.com') {
    return { src: image.url };
  }

  const candidates = IMAGE_WIDTHS[placement];
  const limit = candidates[candidates.length - 1];
  const sourceWidth = image.width && Number.isFinite(image.width) && image.width >= 1
    ? Math.floor(image.width) : null;
  const maximum = Math.min(sourceWidth ?? limit, limit);
  const widths = [...candidates.filter(width => width < maximum), maximum];
  const atWidth = (width: number) => {
    const resized = new URL(url);
    // Preserve Shopify's version parameter and let its CDN negotiate the format.
    resized.searchParams.set('width', String(width));
    return resized.href;
  };
  const src = atWidth(widths[Math.floor((widths.length - 1) / 2)]);
  // Without source dimensions, Shopify may clamp a requested width. Avoid
  // inaccurate width descriptors until the original width is known.
  if (!sourceWidth) return { src };
  return {
    src,
    srcset: widths.map(width => `${atWidth(width)} ${width}w`).join(', '),
    sizes,
  };
}
