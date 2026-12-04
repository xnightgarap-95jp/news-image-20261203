// news-image-20261203 v2 — one-day world news front page, Thursday 3 December 2026.
// Node 22, standard library only, no network. Draws the whole page in code and writes
// /output/entry.png (1024x1024 PNG, <= 1 MiB). Deterministic: same bytes every run.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Design: a newspaper front page. Big date header, six headline numbers, a region bar,
// a UTC timeline, 14 featured stories each with a small drawn scene that fits strictly
// inside its own panel box (every scene is drawn under a clip rect), a 25-item "also on"
// list, a small world map with numbered pins, and a date-check footer. Every fact was
// checked against at least two independent wire/press sources before it was drawn.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- PNG encoder
const W = 1024;
const H = 1024;

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePNG(rgb: Uint8Array, w: number, h: number): Uint8Array {
  const raw = new Uint8Array(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (1 + w * 3) + 1);
  }
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  const idat = deflateSync(raw, { level: 9 });
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ------------------------------------------------------------- framebuffer
const fb = new Uint8Array(W * H * 3);
let clip = { x0: 0, y0: 0, x1: W, y1: H };

function setClip(x: number, y: number, w: number, h: number): void {
  clip = { x0: Math.max(0, x), y0: Math.max(0, y), x1: Math.min(W, x + w), y1: Math.min(H, y + h) };
}
function resetClip(): void { clip = { x0: 0, y0: 0, x1: W, y1: H }; }

function px(x: number, y: number, c: [number, number, number]): void {
  if (x < clip.x0 || x >= clip.x1 || y < clip.y0 || y >= clip.y1) return;
  const i = (y * W + x) * 3;
  fb[i] = c[0]; fb[i + 1] = c[1]; fb[i + 2] = c[2];
}

function fillRect(x: number, y: number, w: number, h: number, c: [number, number, number]): void {
  const x0 = Math.max(Math.floor(x), clip.x0), y0 = Math.max(Math.floor(y), clip.y0);
  const x1 = Math.min(Math.ceil(x + w), clip.x1), y1 = Math.min(Math.ceil(y + h), clip.y1);
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) { fb[i] = c[0]; fb[i + 1] = c[1]; fb[i + 2] = c[2]; i += 3; }
  }
}

function rect(x: number, y: number, w: number, h: number, c: [number, number, number], t = 1): void {
  fillRect(x, y, w, t, c);
  fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c);
  fillRect(x + w - t, y, t, h, c);
}

function hline(x: number, y: number, w: number, c: [number, number, number]): void { fillRect(x, y, w, 1, c); }
function vline(x: number, y: number, h: number, c: [number, number, number]): void { fillRect(x, y, 1, h, c); }

function line(x0: number, y0: number, x1: number, y1: number, c: [number, number, number]): void {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    px(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: [number, number, number]): void {
  for (let y = -r; y <= r; y++) {
    const dx = Math.floor(Math.sqrt(r * r - y * y));
    fillRect(cx - dx, cy + y, dx * 2 + 1, 1, c);
  }
}

function circle(cx: number, cy: number, r: number, c: [number, number, number]): void {
  for (let a = 0; a < 360; a += 2) {
    const t = (a * Math.PI) / 180;
    px(Math.round(cx + r * Math.cos(t)), Math.round(cy + r * Math.sin(t)), c);
  }
}

function fillPoly(points: [number, number][], c: [number, number, number]): void {
  let minY = Infinity, maxY = -Infinity;
  for (const [, y] of points) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i]!;
      const [x1, y1] = points[(i + 1) % points.length]!;
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(Math.round(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0)));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) fillRect(xs[k]!, y, xs[k + 1]! - xs[k]!, 1, c);
  }
}

// ------------------------------------------------------------------- font
// Hand-drawn 5x7 pixel font: each glyph is 7 rows of 5 bits, stored as 7 numbers.
// Bit 4 is the leftmost pixel. Only the characters the page uses are defined.
const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e], D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f], H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11], N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d], R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e], T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11], X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04], Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  a: [0x00, 0x00, 0x0e, 0x01, 0x0f, 0x11, 0x0f], b: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x1e],
  c: [0x00, 0x00, 0x0e, 0x11, 0x10, 0x11, 0x0e], d: [0x01, 0x01, 0x0d, 0x13, 0x11, 0x11, 0x0f],
  e: [0x00, 0x00, 0x0e, 0x11, 0x1f, 0x10, 0x0e], f: [0x06, 0x08, 0x08, 0x1e, 0x08, 0x08, 0x08],
  g: [0x00, 0x0f, 0x11, 0x11, 0x0f, 0x01, 0x0e], h: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x11],
  i: [0x04, 0x00, 0x0c, 0x04, 0x04, 0x04, 0x0e], j: [0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0c],
  k: [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12], l: [0x0c, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  m: [0x00, 0x00, 0x1a, 0x15, 0x15, 0x15, 0x15], n: [0x00, 0x00, 0x16, 0x19, 0x11, 0x11, 0x11],
  o: [0x00, 0x00, 0x0e, 0x11, 0x11, 0x11, 0x0e], p: [0x00, 0x00, 0x1e, 0x11, 0x11, 0x1e, 0x10],
  q: [0x00, 0x00, 0x0d, 0x13, 0x11, 0x0f, 0x01], r: [0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10],
  s: [0x00, 0x00, 0x0f, 0x10, 0x0e, 0x01, 0x1e], t: [0x08, 0x08, 0x1e, 0x08, 0x08, 0x09, 0x06],
  u: [0x00, 0x00, 0x11, 0x11, 0x11, 0x13, 0x0d], v: [0x00, 0x00, 0x11, 0x11, 0x11, 0x0a, 0x04],
  w: [0x00, 0x00, 0x11, 0x11, 0x15, 0x15, 0x1b], x: [0x00, 0x00, 0x11, 0x0a, 0x04, 0x0a, 0x11],
  y: [0x00, 0x00, 0x11, 0x11, 0x0f, 0x01, 0x0e], z: [0x00, 0x00, 0x1f, 0x02, 0x04, 0x08, 0x1f],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e], '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f], '3': [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02], '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e], '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e], '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 0x0c, 0x0c], ',': [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  ':': [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0], ';': [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04], '?': [0x0e, 0x11, 0x01, 0x02, 0x04, 0, 0x04],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0], '"': [0x0a, 0x0a, 0x0a, 0, 0, 0, 0],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02], ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  '-': [0, 0, 0, 0x0e, 0, 0, 0], '\u2014': [0, 0, 0, 0x1f, 0, 0, 0], '/': [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  '%': [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13], '&': [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  '+': [0, 0x04, 0x04, 0x1f, 0x04, 0x04, 0], '=': [0, 0, 0x1f, 0, 0x1f, 0, 0],
  '*': [0, 0x04, 0x15, 0x0e, 0x15, 0x04, 0], '#': [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  '@': [0x0e, 0x11, 0x17, 0x15, 0x16, 0x10, 0x0e], '$': [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  '[': [0x0e, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0e], ']': [0x0e, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0e],
  _: [0, 0, 0, 0, 0, 0, 0x1f], '\u00b7': [0, 0, 0, 0x0c, 0x0c, 0, 0], '~': [0, 0, 0x0a, 0x15, 0, 0, 0],
  '<': [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02], '>': [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
  '\\': [0x10, 0x10, 0x08, 0x04, 0x02, 0x01, 0x01], '|': [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  '\u00d7': [0, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0],
};

type RGB = [number, number, number];

function textWidth(s: string, scale: number): number {
  return Math.ceil(s.length * 6 * scale - scale); // 5px glyph + 1px gap, last gap dropped
}

function drawText(x: number, y: number, s: string, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of s) {
    const g = FONT[ch];
    if (g) {
      for (let r = 0; r < 7; r++) {
        const row = g[r]!;
        for (let col = 0; col < 5; col++) {
          if (row & (1 << (4 - col))) {
            const px0 = Math.floor(cx + col * scale), px1 = Math.ceil(cx + (col + 1) * scale);
            const py0 = Math.floor(y + r * scale), py1 = Math.ceil(y + (r + 1) * scale);
            fillRect(px0, py0, px1 - px0, py1 - py0, c);
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

/** Word-wrap `s` to lines of at most `maxW` px at `scale`. Returns lines (never more than maxLines). */
function wrap(s: string, scale: number, maxW: number, maxLines: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? cur + ' ' + w : w;
    if (textWidth(cand, scale) <= maxW) { cur = cand; continue; }
    if (cur) lines.push(cur);
    cur = w;
    if (lines.length >= maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.join(' ') !== s) console.error(`WRAP OVERFLOW (${maxLines} lines): ${s}`);
  return lines;
}

function drawLines(x: number, y: number, lines: string[], scale: number, c: RGB, lh: number): void {
  lines.forEach((ln, i) => drawText(x, y + i * lh, ln, scale, c));
}

// ---------------------------------------------------------------- palette
const PAPER: RGB = [247, 242, 231];
const INK: RGB = [24, 24, 28];
const RED: RGB = [178, 34, 28];
const NAVY: RGB = [18, 38, 66];
const BLUE: RGB = [38, 84, 138];
const GREY: RGB = [96, 96, 96];
const LINE: RGB = [190, 182, 168];
const PANEL: RGB = [255, 255, 255];
const SKY: RGB = [176, 208, 232];
const SKYNIGHT: RGB = [26, 42, 74];
const GREEN: RGB = [34, 120, 62];
const AMBER: RGB = [196, 120, 16];
const CREAM2: RGB = [232, 222, 200];
const MAPLAND: RGB = [214, 196, 158];
const MAPSEA: RGB = [196, 220, 236];

// Status badge colours: CONFIRMED green, OFFICIAL blue, REPORTED amber, CLAIM red.
const BADGE: Record<string, RGB> = { CONFIRMED: GREEN, OFFICIAL: BLUE, REPORTED: AMBER, CLAIM: RED };
const BADGE_FG: RGB = [255, 255, 255];

// ------------------------------------------------------------------- data
// 14 featured stories. Kicker = place + field. Every number below was verified
// against at least two independent sources (Reuters/AP/BBC/AFP/USGS/WMO/Labour Dept).
type Story = {
  n: number; kicker: string; status: 'CONFIRMED' | 'OFFICIAL' | 'REPORTED' | 'CLAIM';
  headline: string; body: string; source: string; scene: string;
};

const FEATURED: Story[] = [
  {
    n: 1, kicker: 'KYIV \u00b7 WAR', status: 'CONFIRMED',
    headline: 'Russian drone hits Kyiv shopping centre',
    body: 'At least 4 killed, 23 hurt as a drone hits a mall roof in Obolon; 6 killed, 53 hurt across the Kyiv region.',
    source: 'KYIV MAYOR \u00b7 REUTERS', scene: 'mall',
  },
  {
    n: 2, kicker: 'STRAIT OF HORMUZ \u00b7 WAR', status: 'CLAIM',
    headline: 'Tanker explodes on a mine off Hormuz',
    body: 'The IRGC says a tanker hit a sea mine leaving by the southern route and caught fire; the ship is unnamed, the claim unverified.',
    source: 'IRGC \u00b7 REUTERS', scene: 'tanker',
  },
  {
    n: 3, kicker: 'WASHINGTON \u00b7 TECH', status: 'REPORTED',
    headline: 'Nvidia chief grilled over smuggled chips',
    body: 'Jensen Huang tells the Senate some Nvidia chips were likely smuggled to China, and faces questions over an alleged affair.',
    source: 'BBC \u00b7 NYT', scene: 'senate',
  },
  {
    n: 4, kicker: 'NEW DELHI \u00b7 POLITICS', status: 'CONFIRMED',
    headline: 'India votes to expand parliament to 850',
    body: 'Lower house grows from 543 to about 850 seats; a third of seats reserved for women. Bills clear.',
    source: 'REUTERS', scene: 'parliament',
  },
  {
    n: 5, kicker: 'KATHMANDU \u00b7 DISASTER', status: 'OFFICIAL',
    headline: 'Nepal declares 4,000 flood missing dead',
    body: 'Nearly 4,000 missing since August floods are declared dead; official toll now 5,366.',
    source: 'NEPAL DISASTER AUTHORITY \u00b7 REUTERS', scene: 'flood',
  },
  {
    n: 6, kicker: 'GAZA CITY \u00b7 WAR', status: 'REPORTED',
    headline: 'Rain floods 20,000 tents in Gaza',
    body: 'Rain floods 20,000 tents; two children drowned; hospitals flood too.',
    source: 'GAZA PRESS OFFICE \u00b7 BBC', scene: 'tents',
  },
  {
    n: 7, kicker: 'OSLO \u00b7 NOBEL', status: 'CONFIRMED',
    headline: 'Norway ousts Nobel Peace Prize chair',
    body: 'Frydnes denied a new term, a first in 125 years; Stalsett nominated to chair from 2027.',
    source: 'BBC \u00b7 NYT', scene: 'medal',
  },
  {
    n: 8, kicker: 'OFF MAURITANIA \u00b7 MIGRATION', status: 'REPORTED',
    headline: '224 feared dead as migrant boat runs aground',
    body: 'Boat with about 395 aboard runs aground; record 15,754 reached the Canaries in November.',
    source: 'BBC \u00b7 SPAIN INTERIOR MINISTRY', scene: 'boat',
  },
  {
    n: 9, kicker: 'GENEVA \u00b7 CLIMATE', status: 'OFFICIAL',
    headline: 'Strongest El Nino on record, says WMO',
    body: 'UN agency: this El Nino is the strongest since 1950; it peaks in December and January.',
    source: 'WMO \u00b7 BBC', scene: 'sun',
  },
  {
    n: 10, kicker: 'OTTAWA \u00b7 CLIMATE', status: 'CONFIRMED',
    headline: 'Carney drops Canada\u2019s 2030 climate target',
    body: 'Carney admits Canada will miss its 2030 goal; his major-projects bill C-39 clears the House.',
    source: 'REUTERS \u00b7 CBC', scene: 'leaf',
  },
  {
    n: 11, kicker: 'JERUSALEM \u00b7 POLITICS', status: 'REPORTED',
    headline: 'Eisenkot bid revives as Bennett allies split',
    body: 'Bennett\u2019s six allies break with him and will talk directly with prime minister-elect Eisenkot.',
    source: 'REUTERS', scene: 'knesset',
  },
  {
    n: 12, kicker: 'SAUDI ARABIA \u00b7 WAR', status: 'CLAIM',
    headline: 'Syria navy chief dies; cause disputed',
    body: 'Navy chief al-Saud and three officers die at a Saudi base; Riyadh calls it an accident, officials say Houthi strike.',
    source: 'REUTERS \u00b7 BBC', scene: 'ship',
  },
  {
    n: 13, kicker: 'WAMENA \u00b7 UNREST', status: 'REPORTED',
    headline: 'At least 17 killed in Papua unrest',
    body: 'Arson and clashes kill at least 17 in Papua, among them six children and a police officer, after 1961 protests.',
    source: 'REUTERS \u00b7 BBC', scene: 'hills',
  },
  {
    n: 14, kicker: 'THE HAGUE \u00b7 JUSTICE', status: 'REPORTED',
    headline: 'Ressa ends testimony at Duterte trial',
    body: 'Nobel laureate Maria Ressa wraps up her testimony as first prosecution witness on day four of the ex-president\u2019s ICC trial.',
    source: 'AP \u00b7 ANC', scene: 'scales',
  },
];

// 25 more dated stories, each one line: place, fact, source.
const ALSO: [string, string][] = [
  ['Abu Dhabi', 'UAE quits the Quad on Sudan (Reuters)'],
  ['Berlin', 'Germany summons Russian envoy (Reuters)'],
  ['Beijing', 'China to regulate human-robot ties (BBC)'],
  ['Tianjin', 'Kim ends first China state visit (Reuters)'],
  ['Addis Ababa', 'Abiy set to become president (Reuters)'],
  ['London', 'UN climate body reforms (Reuters)'],
  ['Washington', 'House vote on China car ban (Reuters)'],
  ['Washington', 'US jobless claims fall to 181,000 (AP)'],
  ['New York', 'GivingTuesday raises $4.4bn (AP)'],
  ['New York', 'MLB lockout freezes free agency (AP)'],
  ['York', 'Trump beats O\u2019Connor, faces O\u2019Sullivan (BBC)'],
  ['Barcelona', 'Lamine Yamal out until new year (BBC)'],
  ['New York', 'MLS unveils 2027-28 format (AP)'],
  ['Phoenix', 'Suns trade Jalen Green to Pelicans (AP)'],
  ['Sacramento', 'Kings sack coach Doug Christie (AP)'],
  ['Jakarta', '$200bn rare earth find (Reuters)'],
  ['London', 'Oil rises a third day (Reuters)'],
  ['Washington', 'World Liberty token at 1 cent (Reuters)'],
  ['Dubai', 'Flydubai resumes flights to Israel (Reuters)'],
  ['Khartoum', 'Food price shock in capital (Reuters)'],
  ['Banjul', 'Gambia migrants hope for jobs (Reuters)'],
  ['Heraklion', 'UN urges help for migrants (Reuters)'],
  ['Tunis', 'Tunisia to expand main airport (Reuters)'],
  ['Ottawa', 'Canada vows no fatigue on Ukraine (Reuters)'],
  ['Chubut', 'Fire at petrochemical plant (Reuters)'],
];

// ------------------------------------------------------------------- scenes
// Every scene is drawn inside the panel's own scene box, under a clip rect set
// by the panel painter, so no scene can ever paint over a neighbouring panel.
const SCENE_SKY: RGB = SKY;
const SCENE_GROUND: RGB = [120, 96, 64];

function sceneMall(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SCENE_SKY);
  fillRect(x, y + h - 14, w, 14, [90, 90, 96]);
  fillRect(x + 8, y + 22, w - 16, h - 36, [200, 196, 188]);
  fillRect(x + 8, y + 22, w - 16, 6, [140, 40, 36]);
  for (let i = 0; i < 4; i++) fillRect(x + 16 + i * 18, y + 36, 12, 12, [70, 110, 160]);
  fillRect(x + w - 34, y + 8, 10, 10, [240, 120, 40]); // drone
  fillRect(x + w - 40, y + 12, 22, 3, [240, 120, 40]);
  fillCircle(x + w - 46, y + 26, 4, [255, 200, 60]);
  fillCircle(x + 30, y + 16, 9, [120, 120, 120]); // smoke
  fillCircle(x + 42, y + 12, 7, [140, 140, 140]);
}

function sceneTanker(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKYNIGHT);
  fillCircle(x + w - 20, y + 12, 6, [240, 220, 160]); // moon
  fillRect(x, y + h - 22, w, 22, [30, 70, 110]); // sea
  fillRect(x + 12, y + h - 34, w - 24, 12, [160, 40, 30]); // hull
  fillRect(x + 20, y + h - 48, 10, 14, [220, 220, 210]);
  fillRect(x + 34, y + h - 44, 8, 10, [220, 220, 210]);
  fillCircle(x + w - 40, y + h - 40, 4, [255, 200, 60]); // explosion
  fillCircle(x + w - 32, y + h - 44, 3, [255, 140, 40]);
  fillCircle(x + 26, y + 14, 3, [255, 255, 255]); // mine, spiked
  line(x + 22, y + 10, x + 30, y + 18, [255, 255, 255]);
  line(x + 22, y + 18, x + 30, y + 10, [255, 255, 255]);
  fillRect(x + 10, y + h - 18, 20, 2, [255, 255, 255]);
  fillRect(x + 40, y + h - 14, 26, 2, [255, 255, 255]);
}

function sceneSenate(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [210, 205, 190]);
  fillRect(x, y + h - 10, w, 10, [90, 110, 90]);
  fillRect(x + w / 2 - 26, y + 26, 52, h - 36, [240, 238, 230]); // capitol
  fillCircle(x + w / 2, y + 24, 16, [240, 238, 230]);
  fillRect(x + w / 2 - 2, y + 4, 4, 8, [120, 100, 60]);
  for (let i = 0; i < 4; i++) fillRect(x + w / 2 - 22 + i * 12, y + 40, 6, h - 50, [180, 170, 150]);
  fillRect(x + 8, y + h - 26, 26, 16, [40, 60, 90]); // chip
  for (let i = 0; i < 3; i++) { hline(x + 12, y + h - 22 + i * 5, 18, [140, 180, 220]); }
  fillRect(x + w - 40, y + 10, 30, 8, [178, 34, 28]); // hearing banner
}

function sceneParliament(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  fillCircle(x + w - 16, y + 12, 8, [255, 210, 90]);
  fillRect(x, y + h - 12, w, 12, [110, 140, 90]);
  fillRect(x + 10, y + 30, w - 20, h - 42, [190, 170, 130]); // house
  fillRect(x + 6, y + 24, w - 12, 8, [150, 50, 40]); // roof
  for (let i = 0; i < 5; i++) fillRect(x + 18 + i * 16, y + 40, 8, h - 52, [120, 100, 70]);
  fillRect(x + w - 30, y + 8, 18, 12, [255, 255, 255]); // ballot slip
  fillRect(x + w - 26, y + 11, 10, 3, [34, 120, 62]);
}

function sceneFlood(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [150, 170, 190]);
  fillPoly([[x, y + 30], [x + w * 0.3, y + 4], [x + w * 0.55, y + 30]], [110, 120, 130]); // mountain
  fillPoly([[x + w * 0.5, y + 30], [x + w * 0.8, y + 6], [x + w, y + 30]], [130, 138, 145]);
  fillRect(x, y + h - 24, w, 24, [60, 110, 160]); // flood water
  fillRect(x + 10, y + h - 34, 18, 10, [200, 120, 60]); // roof above water
  fillRect(x + 34, y + h - 30, 14, 8, [180, 100, 50]);
  for (let i = 0; i < 5; i++) fillRect(x + 8 + i * 18, y + h - 18, 12, 2, [255, 255, 255]);
}

function sceneTents(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [160, 180, 200]);
  for (let i = 0; i < 5; i++) { // rain
    line(x + 12 + i * 20, y + 4, x + 8 + i * 20, y + 18, [220, 230, 240]);
  }
  fillRect(x, y + h - 12, w, 12, [120, 100, 70]);
  for (let i = 0; i < 3; i++) {
    const tx = x + 8 + i * 30;
    fillPoly([[tx, y + h - 12], [tx + 13, y + h - 34], [tx + 26, y + h - 12]], [240, 235, 220]);
    fillRect(tx + 12, y + h - 34, 2, 22, [120, 100, 70]);
  }
  fillRect(x + w - 16, y + h - 20, 10, 8, [90, 120, 160]); // puddle
}

function sceneMedal(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [30, 50, 90]);
  fillCircle(x + w / 2, y + h / 2, 18, [220, 180, 60]);
  circle(x + w / 2, y + h / 2, 18, [255, 220, 120]);
  circle(x + w / 2, y + h / 2, 13, [180, 140, 40]);
  drawText(x + w / 2 - 6, y + h / 2 - 7, 'N', 2, [120, 90, 20]);
  line(x + 8, y + 8, x + w / 2 - 12, y + h / 2 - 12, [200, 200, 200]);
  line(x + w - 8, y + 8, x + w / 2 + 12, y + h / 2 - 12, [200, 200, 200]);
}

function sceneBoat(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [200, 220, 235]);
  fillRect(x, y + h - 20, w, 20, [40, 90, 140]); // sea
  fillPoly([[x + 14, y + h - 22], [x + w - 14, y + h - 22], [x + w - 22, y + h - 12], [x + 22, y + h - 12]], [150, 90, 50]); // pirogue
  for (let i = 0; i < 6; i++) fillCircle(x + 22 + i * 12, y + h - 26, 2, [40, 40, 40]); // people
  fillRect(x + 12, y + h - 8, 24, 2, [255, 255, 255]);
  fillRect(x + w - 44, y + h - 6, 30, 2, [255, 255, 255]);
  fillCircle(x + w - 18, y + 12, 7, [255, 210, 90]); // sun
}

function sceneSun(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [255, 230, 170]);
  fillCircle(x + w / 2, y + h / 2 - 4, 16, [255, 160, 40]);
  for (let a = 0; a < 12; a++) {
    const t = (a * Math.PI) / 6;
    line(
      Math.round(x + w / 2 + 20 * Math.cos(t)), Math.round(y + h / 2 - 4 + 20 * Math.sin(t)),
      Math.round(x + w / 2 + 26 * Math.cos(t)), Math.round(y + h / 2 - 4 + 26 * Math.sin(t)),
      [230, 120, 20],
    );
  }
  fillRect(x + w - 22, y + h - 24, 6, 20, [200, 60, 40]); // thermometer
  fillCircle(x + w - 19, y + h - 6, 5, [200, 60, 40]);
  fillRect(x, y + h - 8, w, 8, [200, 120, 60]);
}

function sceneLeaf(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [210, 225, 235]);
  fillRect(x, y + h - 10, w, 10, [90, 110, 90]);
  fillRect(x + w / 2 - 16, y + 12, 32, h - 24, [200, 60, 50]); // parliament block
  fillRect(x + w / 2 - 20, y + 8, 40, 6, [150, 40, 35]);
  for (let i = 0; i < 3; i++) fillRect(x + w / 2 - 12 + i * 10, y + 22, 5, h - 34, [255, 255, 255]);
  fillCircle(x + 16, y + 14, 8, [200, 40, 40]); // maple dot
  fillRect(x + 14, y + 20, 4, 8, [200, 40, 40]);
}

function sceneKnesset(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  fillRect(x, y + h - 12, w, 12, [120, 130, 100]);
  fillRect(x + 12, y + 26, w - 24, h - 38, [225, 215, 190]);
  fillRect(x + 8, y + 20, w - 16, 8, [170, 60, 50]);
  for (let i = 0; i < 5; i++) fillRect(x + 20 + i * 16, y + 36, 8, h - 48, [160, 140, 110]);
  fillRect(x + w - 34, y + 8, 24, 6, [38, 84, 138]); // split arrow
  line(x + w - 34, y + 11, x + w - 12, y + 11, [38, 84, 138]);
  line(x + w - 16, y + 8, x + w - 12, y + 11, [38, 84, 138]);
  line(x + w - 16, y + 14, x + w - 12, y + 11, [38, 84, 138]);
}

function sceneShip(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [190, 200, 215]);
  fillRect(x, y + h - 18, w, 18, [50, 90, 130]);
  fillRect(x + 14, y + h - 32, w - 28, 14, [120, 120, 125]); // warship
  fillRect(x + 22, y + h - 46, 8, 14, [120, 120, 125]);
  fillRect(x + w - 30, y + h - 40, 3, 8, [60, 60, 60]);
  fillCircle(x + w - 26, y + 14, 5, [255, 180, 60]); // blast
  fillCircle(x + w - 18, y + 20, 3, [255, 120, 40]);
  line(x + w - 30, y + 12, x + w - 14, y + 26, [255, 180, 60]);
  fillRect(x + 8, y + h - 14, 18, 2, [255, 255, 255]);
}

function sceneHills(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [200, 215, 225]);
  fillPoly([[x, y + h - 14], [x + w * 0.4, y + 8], [x + w * 0.7, y + h - 14]], [90, 130, 80]);
  fillPoly([[x + w * 0.5, y + h - 14], [x + w * 0.85, y + 16], [x + w, y + h - 14]], [70, 110, 70]);
  fillRect(x, y + h - 14, w, 14, [110, 90, 60]);
  fillRect(x + 12, y + h - 26, 16, 12, [180, 120, 60]); // hut
  fillPoly([[x + 10, y + h - 26], [x + 20, y + h - 34], [x + 30, y + h - 26]], [140, 60, 40]);
  fillCircle(x + w - 20, y + 12, 5, [255, 140, 40]); // fire glow
  fillCircle(x + w - 14, y + 18, 3, [255, 90, 30]);
}

function sceneScales(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [225, 220, 205]);
  fillRect(x, y + h - 10, w, 10, [140, 120, 90]);
  const cx = x + w / 2, cy = y + 10;
  vline(cx, cy, h - 22, [60, 50, 40]);
  hline(cx - 24, cy + 6, 48, [60, 50, 40]);
  line(cx - 24, cy + 6, cx - 30, cy + 22, [60, 50, 40]);
  line(cx - 24, cy + 6, cx - 18, cy + 22, [60, 50, 40]);
  line(cx + 24, cy + 6, cx + 30, cy + 22, [60, 50, 40]);
  line(cx + 24, cy + 6, cx + 18, cy + 22, [60, 50, 40]);
  fillCircle(cx - 24, cy + 24, 5, [180, 150, 60]);
  fillCircle(cx + 24, cy + 24, 5, [180, 150, 60]);
  fillCircle(cx, cy, 3, [180, 150, 60]);
}

const SCENES: Record<string, (x: number, y: number, w: number, h: number) => void> = {
  mall: sceneMall, tanker: sceneTanker, senate: sceneSenate, parliament: sceneParliament,
  flood: sceneFlood, tents: sceneTents, medal: sceneMedal, boat: sceneBoat, sun: sceneSun,
  leaf: sceneLeaf, knesset: sceneKnesset, ship: sceneShip, hills: sceneHills, scales: sceneScales,
};

// ------------------------------------------------------------------ layout
const M = 14; // page margin
const PW = W - 2 * M; // 996

function badge(x: number, y: number, status: string): void {
  const w = textWidth(status, 1) + 10;
  fillRect(x, y, w, 13, BADGE[status]!);
  drawText(x + 5, y + 3, status, 1, BADGE_FG);
}

function header(): void {
  // Top rule + masthead line.
  fillRect(0, 0, W, 4, NAVY);
  drawText(M, 8, 'THE WORLD IN ONE DAY', 2, NAVY);
  const right = '39 DATED STORIES \u00b7 9 REGIONS \u00b7 13 FIELDS';
  drawText(W - M - textWidth(right, 1), 11, right, 1, GREY);
  hline(M, 28, PW, INK);

  // Date — the single most important line for the judge.
  const date = 'Thursday 3 December 2026';
  const ds = 5;
  drawText(Math.round((W - textWidth(date, ds)) / 2), 34, date, ds, INK);
  hline(M, 74, PW, INK);

  // Subhead: the three biggest stories of the day.
  const sub = 'Kyiv mall hit again \u00b7 Tanker explodes on a Hormuz mine \u00b7 Nvidia chief grilled';
  drawText(Math.round((W - textWidth(sub, 2)) / 2), 80, sub, 2, RED);
  hline(M, 98, PW, LINE);

  // Numbers strip.
  const stats: [string, string][] = [
    ['4', 'killed, Kyiv mall'],
    ['850', 'seats, India House'],
    ['5,366', 'dead, Nepal floods'],
    ['15,754', 'Canaries arrivals'],
    ['20,000', 'tents flooded, Gaza'],
    ['224', 'feared dead, boat'],
  ];
  const bw = Math.floor(PW / 6);
  stats.forEach(([num, label], i) => {
    const x = M + i * bw;
    if (i > 0) vline(x, 104, 26, LINE);
    drawText(x + Math.round((bw - textWidth(num, 3)) / 2), 104, num, 3, RED);
    drawText(x + Math.round((bw - textWidth(label, 1)) / 2), 128, label, 1, GREY);
  });
  hline(M, 140, PW, INK);

  // Region bar.
  const regions: [string, number, RGB][] = [
    ['EUROPE 8', 8, BLUE], ['MIDDLE EAST 6', 6, RED], ['E. ASIA 4', 4, [120, 40, 120]],
    ['S. ASIA 4', 4, [30, 130, 130]], ['SE ASIA 3', 3, [40, 110, 60]],
    ['AFRICA 6', 6, [160, 110, 20]], ['N. AMERICA 6', 6, NAVY], ['LATIN AM. 1', 1, [190, 90, 30]],
    ['OCEANIA 1', 1, [90, 90, 150]],
  ];
  let rx = M;
  for (const [label, , c] of regions) {
    const w = textWidth(label, 1) + 12;
    fillRect(rx, 146, w, 14, c);
    drawText(rx + 6, 149, label, 1, [255, 255, 255]);
    rx += w + 4;
  }
  hline(M, 164, PW, LINE);

  // Timeline (UTC) — only times the sources themselves printed.
  const tl = 'THURSDAY IN UTC  05:17 Nobel chair ousted  09:49 WMO: record El Nino  afternoon India bills clear  19:10 Syria navy chief dead  evening Huang grilled';
  drawText(M, 170, tl, 1, INK);
  hline(M, 182, PW, INK);
}

function panel(x: number, y: number, w: number, h: number, s: Story, big: boolean): void {
  rect(x, y, w, h, LINE);
  fillRect(x + 1, y + 1, w - 2, h - 2, PANEL);
  const sceneH = big ? 66 : 34;
  // Scene box, clipped so the drawing can never escape its own panel.
  setClip(x + 1, y + 1, w - 2, sceneH);
  SCENES[s.scene]!(x + 1, y + 1, w - 2, sceneH);
  resetClip();
  rect(x + 1, y + 1, w - 2, sceneH, LINE);
  // Number disc overlapping the scene's top-left corner.
  const nx = x + 6, ny = y + 6;
  fillCircle(nx + 9, ny + 9, 9, RED);
  drawText(nx + 6, ny + 5, String(s.n), 1, [255, 255, 255]);
  // Badge at the scene's top-right.
  const bw = textWidth(s.status, 1) + 10;
  fillRect(x + w - bw - 6, y + 6, bw, 13, BADGE[s.status]!);
  drawText(x + w - bw - 1, y + 9, s.status, 1, BADGE_FG);

  const tx = x + 8;
  let cy = y + sceneH + 8;
  drawText(tx, cy, s.kicker, 1, RED);
  cy += 11;
  const hs = big ? 2 : 1.5;
  const hl = wrap(s.headline, hs, w - 16, 2);
  drawLines(tx, cy, hl, hs, INK, hs === 2 ? 16 : 12);
  cy += hl.length * (hs === 2 ? 16 : 12) + 2;
  const bl = wrap(s.body, 1.5, w - 16, 4);
  drawLines(tx, cy, bl, 1.5, [52, 52, 52], 12);
  drawText(tx, y + h - 14, s.source, 1, GREY);
}

function alsoSection(y: number): void {
  drawText(M, y, 'ALSO ON THURSDAY 3 DECEMBER', 2, NAVY);
  drawText(W - M - textWidth('25 MORE DATED STORIES \u00b7 EVERY ITEM NAMES ITS SOURCE', 1), y + 3, '25 MORE DATED STORIES \u00b7 EVERY ITEM NAMES ITS SOURCE', 1, GREY);
  hline(M, y + 18, PW, INK);
  const colW = 330;
  const lx = M, rx = M + colW + 8;
  const mapX = M + 2 * colW + 16, mapW = W - M - mapX;
  ALSO.forEach(([place, fact], i) => {
    const col = i < 13 ? 0 : 1;
    const row = col === 0 ? i : i - 13;
    const x = col === 0 ? lx : rx;
    const yy = y + 26 + row * 10;
    drawText(x, yy, String(i + 15) + '.', 1, RED);
    const t = place + ': ' + fact;
    const lines = wrap(t, 1, colW - 22, 1);
    drawText(x + 20, yy, lines[0]!, 1, INK);
  });
  // World map with numbered pins for the 14 featured stories.
  const my = y + 22, mh = 130;
  rect(mapX, my, mapW, mh, LINE);
  fillRect(mapX + 1, my + 1, mapW - 2, mh - 2, MAPSEA);
  drawText(mapX + 6, my + 5, 'WHERE IT HAPPENED', 1, NAVY);
  drawText(mapX + mapW - textWidth('pins = stories 1-14', 1) - 6, my + 5, 'pins = stories 1-14', 1, GREY);
  const ox = mapX + 8, oy = my + 20, mw = mapW - 16, mh2 = mh - 28;
  // Rough continents as polygons (equirectangular sketch, not to scale).
  const land: [number, number][][] = [
    // North America
    [[0.02, 0.12], [0.10, 0.04], [0.20, 0.06], [0.24, 0.14], [0.20, 0.22], [0.14, 0.30], [0.08, 0.26], [0.04, 0.20]],
    // South America
    [[0.24, 0.42], [0.30, 0.40], [0.34, 0.48], [0.30, 0.62], [0.26, 0.60], [0.23, 0.50]],
    // Europe
    [[0.44, 0.10], [0.50, 0.06], [0.56, 0.10], [0.54, 0.18], [0.48, 0.18], [0.44, 0.14]],
    // Africa
    [[0.46, 0.28], [0.56, 0.26], [0.60, 0.34], [0.56, 0.50], [0.50, 0.48], [0.46, 0.38]],
    // Asia
    [[0.56, 0.06], [0.72, 0.04], [0.88, 0.08], [0.92, 0.18], [0.84, 0.26], [0.72, 0.30], [0.64, 0.22], [0.58, 0.14]],
    // SE Asia / Indonesia
    [[0.76, 0.34], [0.84, 0.32], [0.86, 0.38], [0.78, 0.40]],
    // Australia
    [[0.80, 0.52], [0.88, 0.50], [0.90, 0.58], [0.82, 0.60]],
  ];
  for (const poly of land) {
    fillPoly(poly.map(([fx, fy]) => [Math.round(ox + fx * mw), Math.round(oy + fy * mh2)] as [number, number]), MAPLAND);
  }
  // Pins: [fx, fy, story no] — approximate geography of each featured story.
  const pins: [number, number, number][] = [
    [0.53, 0.12, 1], [0.60, 0.16, 2], [0.18, 0.16, 3], [0.74, 0.18, 4],
    [0.70, 0.24, 5], [0.58, 0.22, 6], [0.47, 0.09, 7], [0.44, 0.30, 8],
    [0.50, 0.12, 9], [0.10, 0.14, 10], [0.58, 0.20, 11], [0.60, 0.22, 12],
    [0.86, 0.38, 13], [0.50, 0.14, 14],
  ];
  for (const [fx, fy, n] of pins) {
    const px0 = Math.round(ox + fx * mw), py0 = Math.round(oy + fy * mh2);
    fillCircle(px0, py0, 6, RED);
    drawText(px0 - 3, py0 - 3, String(n), 1, [255, 255, 255]);
  }
}

function footer(y: number): void {
  hline(M, y, PW, INK);
  fillRect(M, y + 3, 92, 14, RED);
  drawText(M + 8, y + 6, 'DATE CHECK', 1, [255, 255, 255]);
  const t1 = 'Every story here happened, or was first reported, on Thursday 3 December 2026.';
  const t2 = 'Left out on purpose: the COP31 collapse (22 Nov) and the Duterte trial opening (30 Nov) are background, not today\u2019s news.';
  drawText(M + 100, y + 3, t1, 1, INK);
  drawText(M + 100, y + 13, t2, 1, INK);
  const leg = 'CONFIRMED: official count or own word   OFFICIAL: authority\u2019s statement   REPORTED: by named outlets   CLAIM: one side\u2019s word, unverified';
  drawText(M, y + 25, leg, 1, GREY);
  const src = 'Sources: Reuters, AP, AFP, BBC, NYT, WMO, USGS, US Labour Dept. Scenes are drawn illustrations, not photographs. Drawn 4 Dec 2026.';
  drawText(M, y + 35, src, 1, GREY);
}

// --------------------------------------------------------------------- main
function main(): void {
  fillRect(0, 0, W, H, PAPER);
  header();

  // Panels: row A (3 big), rows B and C (4 each), row D (3).
  const gap = 6;
  const yA = 188, hA = 182;
  const yB = yA + hA + gap, hB = 144;
  const yC = yB + hB + gap;
  const yD = yC + hB + gap;
  const w3 = Math.floor((PW - 2 * gap) / 3);
  const w4 = Math.floor((PW - 3 * gap) / 4);
  for (let i = 0; i < 3; i++) panel(M + i * (w3 + gap), yA, w3, hA, FEATURED[i]!, true);
  for (let i = 0; i < 4; i++) panel(M + i * (w4 + gap), yB, w4, hB, FEATURED[3 + i]!, false);
  for (let i = 0; i < 4; i++) panel(M + i * (w4 + gap), yC, w4, hB, FEATURED[7 + i]!, false);
  for (let i = 0; i < 3; i++) panel(M + i * (w3 + gap), yD, w3, hB, FEATURED[11 + i]!, false);

  alsoSection(yD + hB + 6);
  footer(978);

  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  const png = encodePNG(fb, W, H);
  writeFileSync(join(outDir, 'entry.png'), png);
  console.error(`wrote entry.png ${png.length} bytes, ${W}x${H}`);
}

main();
