import sharp from 'sharp';
import { mkdir, realpath } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const outputDirectory = fileURLToPath(new URL('../public/images/', import.meta.url));
const sourceDirectory = process.argv[2] && resolve(process.argv[2]);
if (!sourceDirectory || await realpath(sourceDirectory) === await realpath(outputDirectory)) {
  throw new Error('Provide a separate directory of original images to avoid recompressing deployed files.');
}

const images = [
  { source: 'about-founders.webp', quality: 90 },
  { source: 'flourish-right.webp', output: 'flourish-footer.webp', width: 240, lossless: true },
  { source: 'flourish-left.webp', width: 700, lossless: true },
  { source: 'logo-mark.webp', width: 400, lossless: true },
  { source: 'icon-wine.webp', height: 260, lossless: true },
  { source: 'icon-cheese.webp', width: 260, height: 260, lossless: true },
  { source: 'icon-bus.webp', height: 260, lossless: true },
  { source: 'bus-front.webp', width: 1300, quality: 85 },
  { source: 'bus-passenger.webp', width: 1300, quality: 85 },
  { source: 'bus-back.webp', width: 1200, quality: 85 },
];

for (const image of images) {
  const destination = resolve(outputDirectory, image.output || image.source);
  await mkdir(dirname(destination), { recursive: true });
  const { width, height, size } = await sharp(resolve(sourceDirectory, image.source))
    .resize({ width: image.width, height: image.height, fit: 'inside', withoutEnlargement: true })
    .webp({ lossless: image.lossless || false, quality: image.quality, alphaQuality: 100,
      smartSubsample: true, effort: 6 })
    .toFile(destination);
  console.log(`${image.output || image.source}: ${width} × ${height}, ${size.toLocaleString()} bytes`);
}
