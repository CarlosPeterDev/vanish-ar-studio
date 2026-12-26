// Renders the PNG and ICO variants from the SVG masters. Run after changing them; outputs are committed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await browser.newPage();
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${readFileSync(new URL(svg, import.meta.url), 'utf8')}`);
  return page.screenshot({ omitBackground: true });
}
const web = new URL('../apps/web/public/icons/', import.meta.url);
for (const [name, svg, size] of [['icon-192.png', 'icon.svg', 192], ['icon-512.png', 'icon.svg', 512], ['maskable-512.png', 'icon-maskable.svg', 512], ['apple-touch-icon.png', 'icon-maskable.svg', 180]]) {
  writeFileSync(new URL(name, web), await png(svg, size));
}
// ICO container with PNG entries (Windows Vista and later).
const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = [];
for (const s of sizes) images.push(await png('icon.svg', s));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const at = 6 + 16 * i;
  head[at] = s % 256; head[at + 1] = s % 256;
  head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(images[i].length, at + 8); head.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
mkdirSync(new URL('../apps/windows/build/', import.meta.url), { recursive: true });
writeFileSync(new URL('../apps/windows/build/icon.ico', import.meta.url), Buffer.concat([head, ...images]));
await browser.close();
