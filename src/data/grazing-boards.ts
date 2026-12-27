import captions from '../assets/grazing-boards/captions.json';

interface BoardPhoto {
  src: string;
  width: number;
  height: number;
  alt: string;
  caption?: string;
}

// Dropping a numbered photo next to captions.json adds it on the next build.
// Use only real event photos once any are available, even during a partial rollout.
const images = import.meta.glob<ImageMetadata>('../assets/grazing-boards/[1-6].{webp,jpg,jpeg,png}', {
  eager: true, import: 'default',
});
const eventPhotos: BoardPhoto[] = [];
for (const [number, { alt, caption }] of Object.entries(captions)) {
  const photo = Object.entries(images).find(([path]) => path.includes(`/${number}.`))?.[1];
  if (photo) {
    eventPhotos.push({
      src: photo.src, width: photo.width, height: photo.height,
      alt: alt.trim() || caption.trim() || 'An All ABoard VA grazing board',
      caption: caption.trim(),
    });
  }
}

const menuPhotos: BoardPhoto[] = [
  { src: '/images/board-holy-smoke.webp', width: 1000, height: 750, alt: 'A round board of cheeses, salami roses, grapes and sliced fruit' },
  { src: '/images/board-gold.webp', width: 1000, height: 750, alt: 'Raspberries, figs, folded prosciutto and wedges of cheese on a gold tray' },
  { src: '/images/board-plant-based.webp', width: 1000, height: 1333, alt: 'Fresh vegetables arranged around dips in purple cabbage leaves' },
  { src: '/images/board-american.webp', width: 1000, height: 1000, alt: 'Strawberries, blueberries, cured meats and cheeses with preserves' },
  { src: '/images/board-mediterranean.webp', width: 1000, height: 1333, alt: 'Mediterranean board with hummus, olives, feta and sweet peppers' },
  { src: '/images/board-brunch.webp', width: 1000, height: 1333, alt: 'Brunch board with citrus, eggs, berries and capers' },
];

export const hasEventPhotos = eventPhotos.length > 0;
export const grazingPhotos = hasEventPhotos ? eventPhotos : menuPhotos;
export const grazingHero = eventPhotos[0]?.src ?? '/images/board-bright-bold.webp';
export const grazingFeature = eventPhotos[0] ?? menuPhotos[0];
