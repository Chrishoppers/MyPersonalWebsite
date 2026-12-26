import fs from 'node:fs';
import path from 'node:path';
import * as fontkit from 'fontkit';
import { Resvg } from '@resvg/resvg-js';

const font = fontkit.openSync('./source/ArtierEN/ArtierEN-2.ttf');
const out = path.resolve('./out'); fs.mkdirSync(out, { recursive: true });

function outline(text) {
  const run = font.layout(text);
  let cursor = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const glyphs = [];
  for (let i = 0; i < run.glyphs.length; i++) {
    const glyph = run.glyphs[i], pos = run.positions[i];
    if (glyph.id !== 0) {
      const b = glyph.bbox;
      minX = Math.min(minX, cursor + pos.xOffset + b.minX);
      minY = Math.min(minY, cursor + pos.xOffset + b.minX === b.minX ? b.minY : b.minY);
      minY = Math.min(minY, pos.yOffset + b.minY);
      minY = Math.min(minY, pos.yOffset + b.minY);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, cursor + pos.xOffset + b.maxX);
      maxY = Math.max(maxY, pos.yOffset + b.maxY);
      glyphs.push(`<path d="${glyph.path.toSVG()}" transform="translate(${(cursor + pos.xOffset).toFixed(1)} ${pos.yOffset.toFixed(1)})"/>`);
    }
    cursor += pos.xAdvance + pos.xOffset;
  }
  return { text, glyphs: glyphs.join(''), advance: cursor, bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY } };
}

const word = outline('Chris Hopper');
const mark = outline('CH');
console.log('WORD', JSON.stringify(word.bounds), 'ADV', word.advance);
console.log('MARK', JSON.stringify(mark.bounds), 'ADV', mark.advance);

// The primary signature. ArtierEN is never re-set by the browser for these
// assets: every outline is baked into the SVG. The star is our own geometry.
const DARK_BLUE_STOPS = `<stop offset="0" stop-color="#72C6FF"/><stop offset=".25" stop-color="#42A2FF"/><stop offset=".50" stop-color="#247FF7"/><stop offset=".75" stop-color="#1D62E8"/><stop offset="1" stop-color="#3E76F5"/>`;
const INK_BLUE_STOPS = `<stop offset="0" stop-color="#071A4B"/><stop offset=".32" stop-color="#0C2B70"/><stop offset=".65" stop-color="#10409C"/><stop offset="1" stop-color="#1A54BE"/>`;
const STAR_STOPS = `<stop offset="0" stop-color="#EFFBFF"/><stop offset="1" stop-color="#7DDBFF"/>`;
const STAR_INK_STOPS = `<stop offset="0" stop-color="#2466D9"/><stop offset="1" stop-color="#0B2A72"/>`;
const STAR_PATH = 'M16 1.8c.7 7.3 3.4 10.9 14.2 14.2C19.4 19.3 16.7 22.9 16 30.2 15.3 22.9 12.6 19.3 1.8 16 12.6 12.7 15.3 9.1 16 1.8Z';
const PAD = 16;
const WORD_W = Math.ceil(word.bounds.width) + PAD * 2;
const WORD_H = Math.ceil(word.bounds.height) + PAD * 2;
const LOGO_W = 6151;
const LOGO_H = WORD_H;
const MARK_W = Math.ceil(mark.bounds.width) + 24;
const MARK_H = Math.ceil(mark.bounds.height) + 24;
const baseline = PAD + word.bounds.maxY;
const wordX = PAD - word.bounds.minX;
const wordGroup = `transform="translate(${wordX} ${baseline}) scale(1 -1)"`;
// Star geometry, placed just after the last r, raised above the baseline.
const STAR_CX = 6017.5, STAR_CY = 332.5, STAR_SCALE = 235 / 28.4;
const star = `<g fill="url(#star-blue)" transform="rotate(8 ${STAR_CX} ${STAR_CY}) translate(${STAR_CX} ${STAR_CY}) scale(${STAR_SCALE}) translate(-16 -16)"><path d="${STAR_PATH}"/></g>`;
const starLight = `<g fill="url(#star-ink-blue)" transform="rotate(8 ${STAR_CX} ${STAR_CY}) translate(${STAR_CX} ${STAR_CY}) scale(${STAR_SCALE}) translate(-16 -16)"><path d="${STAR_PATH}"/></g>`;

function svgWrap(w, h, title, defs, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="ch-title"><title id="ch-title">${title}</title><defs>${defs}</defs>${body}</svg>\n`;
}
const gx1 = wordX + word.bounds.minX, gx2 = wordX + word.bounds.maxX;
const warmDefs = `<linearGradient id="wild-blue" gradientUnits="userSpaceOnUse" x1="${gx1}" y1="${baseline}" x2="${gx2}" y2="${baseline}">${DARK_BLUE_STOPS}</linearGradient><linearGradient id="star-blue" gradientUnits="userSpaceOnUse" x1="${STAR_CX - 118}" y1="${STAR_CY - 118}" x2="${STAR_CX + 118}" y2="${STAR_CY + 118}">${STAR_STOPS}</linearGradient><linearGradient id="ink-blue" gradientUnits="userSpaceOnUse" x1="${gx1}" y1="${baseline}" x2="${gx2}" y2="${baseline}">${INK_BLUE_STOPS}</linearGradient><linearGradient id="star-ink-blue" gradientUnits="userSpaceOnUse" x1="${STAR_CX - 118}" y1="${STAR_CY - 118}" x2="${STAR_CX + 118}" y2="${STAR_CY + 118}">${STAR_INK_STOPS}</linearGradient>`;
const warmWord = `<g fill="url(#wild-blue)" ${wordGroup}>${word.glyphs}</g>`;
const inkWord = `<g fill="url(#ink-blue)" ${wordGroup}>${word.glyphs}</g>`;
const logoDark = svgWrap(LOGO_W, LOGO_H, 'Chris Hopper', warmDefs, `${warmWord}${star}`);
const logoLight = svgWrap(LOGO_W, LOGO_H, 'Chris Hopper', warmDefs, `${inkWord}${starLight}`);
const wordDark = svgWrap(WORD_W, WORD_H, 'Chris Hopper', warmDefs, warmWord);
const wordLight = svgWrap(WORD_W, WORD_H, 'Chris Hopper', warmDefs, inkWord);

const mgx1 = 12 + mark.bounds.minX, mgx2 = 12 + mark.bounds.maxX;
const markBase = 12 + mark.bounds.maxY;
const markTransform = `transform="translate(12 ${markBase}) scale(1 -1)"`;
const markGradient = `<linearGradient id="mark-blue" gradientUnits="userSpaceOnUse" x1="${12 + mark.bounds.minX}" y1="${markBase - mark.bounds.maxY}" x2="${12 + mark.bounds.maxX}" y2="${markBase - mark.bounds.minY}">${DARK_BLUE_STOPS}</linearGradient><linearGradient id="mark-ink-blue" gradientUnits="userSpaceOnUse" x1="${12 + mark.bounds.minX}" y1="${markBase - mark.bounds.maxY}" x2="${12 + mark.bounds.maxX}" y2="${markBase - mark.bounds.minY}">${INK_BLUE_STOPS}</linearGradient>`;
const markDark = svgWrap(MARK_W, MARK_H, 'CH', markGradient, `<g fill="url(#mark-blue)" ${markTransform}>${mark.glyphs}</g>`);
const markLight = svgWrap(MARK_W, MARK_H, 'CH', markGradient, `<g fill="url(#mark-ink-blue)" ${markTransform}>${mark.glyphs}</g>`);

// App tile: ice-blue ink cut into a deep sapphire tile, drawn entirely in vectors.
const TILE_STOPS = `<stop offset="0" stop-color="#2665E8"/><stop offset=".34" stop-color="#1648B7"/><stop offset=".68" stop-color="#0C2C7D"/><stop offset="1" stop-color="#06133F"/>`;
const TILE_CH_STOPS = `<stop offset="0" stop-color="#F5FBFF"/><stop offset="1" stop-color="#A8D8FF"/>`;
const TILE_DEFS = `<linearGradient id="tile-blue" gradientUnits="userSpaceOnUse" x1="26" y1="4" x2="226" y2="252">${TILE_STOPS}</linearGradient><linearGradient id="tile-ch" gradientUnits="userSpaceOnUse" x1="42" y1="42" x2="216" y2="222">${TILE_CH_STOPS}</linearGradient><radialGradient id="tile-light" gradientUnits="userSpaceOnUse" cx="68" cy="30" r="190"><stop offset="0" stop-color="#D6ECFF" stop-opacity=".36"/><stop offset=".55" stop-color="#D6ECFF" stop-opacity=".07"/><stop offset="1" stop-color="#D6ECFF" stop-opacity="0"/></radialGradient><clipPath id="tile-clip"><rect width="256" height="256" rx="58"/></clipPath>`;
const TILE_INK = 'url(#tile-ch)';
// 218 px of ink width in a 256 px tile, optically centred.
const iconScale = 0.169;
const iconTx = (256 - mark.bounds.width * iconScale) / 2 - mark.bounds.minX * iconScale;
const iconTy = (256 - mark.bounds.height * iconScale) / 2 + mark.bounds.maxY * iconScale;
const iconGlyphs = `<g fill="${TILE_INK}" transform="translate(${iconTx.toFixed(4)} ${iconTy.toFixed(4)}) scale(${iconScale} -${iconScale})">${mark.glyphs}</g>`;
const tileBody = `<g clip-path="url(#tile-clip)"><rect width="256" height="256" fill="url(#tile-blue)"/><rect width="256" height="256" fill="url(#tile-light)"/>${iconGlyphs}</g><rect x="1" y="1" width="254" height="254" rx="58" fill="none" stroke="#B8DEFF" stroke-opacity=".52" stroke-width="2"/>`;
const faviconSvg = svgWrap(256, 256, 'Chris Hopper', TILE_DEFS, tileBody);
const appleBody = `<rect width="256" height="256" fill="url(#tile-blue)"/><rect width="256" height="256" fill="url(#tile-light)"/>${iconGlyphs}`;
const appleSvg = svgWrap(256, 256, 'Chris Hopper', TILE_DEFS, appleBody);

const files = {
  'chris-hopper-logo-on-dark.svg': logoDark,
  'chris-hopper-logo-on-light.svg': logoLight,
  'chris-hopper-wordmark-on-dark.svg': wordDark,
  'chris-hopper-wordmark-on-light.svg': wordLight,
  'chris-hopper-mark-on-dark.svg': markDark,
  'chris-hopper-mark-on-light.svg': markLight,
  'chris-hopper-favicon.svg': faviconSvg,
};
for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(out, name), data, 'utf8');

function render(svg, width, height, name) {
  const opts = { fitTo: { mode: 'width', value: width } };
  if (height) opts.fitTo = { mode: 'original' };
  const png = new Resvg(svg, opts).render();
  fs.writeFileSync(path.join(out, name), png.asPng());
  console.log('PNG', name, png.width, png.height);
}
render(logoDark, 1800, 0, 'chris-hopper-logo-on-dark.png');
render(logoLight, 1800, 0, 'chris-hopper-logo-on-light.png');
render(wordDark, 1800, 0, 'chris-hopper-wordmark-on-dark.png');
render(wordLight, 1800, 0, 'chris-hopper-wordmark-on-light.png');
render(markDark, 720, 0, 'chris-hopper-mark-on-dark.png');
render(markLight, 720, 0, 'chris-hopper-mark-on-light.png');
render(faviconSvg, 256, 0, 'chris-hopper-favicon-256.png');
render(faviconSvg, 128, 0, 'chris-hopper-favicon-128.png');
render(faviconSvg, 96, 0, 'chris-hopper-favicon-96.png');
render(faviconSvg, 64, 0, 'chris-hopper-favicon-64.png');
render(faviconSvg, 48, 0, 'chris-hopper-favicon-48.png');
render(faviconSvg, 32, 0, 'chris-hopper-favicon-32.png');
render(faviconSvg, 16, 0, 'chris-hopper-favicon-16.png');
// Standard opaque 180 px touch icon; the device applies its own corner mask.
const touch = new Resvg(appleSvg, { fitTo: { mode: 'width', value: 180 } }).render();
fs.writeFileSync(path.join(out, 'chris-hopper-favicon-180.png'), touch.asPng());
console.log('PNG chris-hopper-favicon-180.png', touch.width, touch.height);
fs.writeFileSync(path.join(out, 'dimensions.json'), JSON.stringify({ word: { width: WORD_W, height: WORD_H }, logo: { width: LOGO_W, height: LOGO_H }, mark: { width: MARK_W, height: MARK_H }, wordBounds: word.bounds, markBounds: mark.bounds, iconScale, iconTx, iconTy }, null, 2));
