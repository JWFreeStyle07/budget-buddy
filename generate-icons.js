/**
 * generate-icons.js — run with: node generate-icons.js
 * Draws a green rounded-square icon with white "BB" text.
 * Zero npm dependencies — pure Node.js PNG encoder.
 */

const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');

function makePNG(size) {
  const buf = Buffer.alloc(size * size * 4);

  // ── helpers ────────────────────────────────────────────────
  function setPixel(x, y, r, g, b, a = 255) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    // Alpha-composite over existing pixel
    const ao = a / 255;
    const ai = buf[i + 3] / 255;
    const af = ao + ai * (1 - ao);
    if (af === 0) return;
    buf[i]     = Math.round((r * ao + buf[i]     * ai * (1 - ao)) / af);
    buf[i + 1] = Math.round((g * ao + buf[i + 1] * ai * (1 - ao)) / af);
    buf[i + 2] = Math.round((b * ao + buf[i + 2] * ai * (1 - ao)) / af);
    buf[i + 3] = Math.round(af * 255);
  }

  // Filled circle (anti-aliased edge)
  function circle(cx, cy, r, R, G, B) {
    const x0 = Math.max(0, Math.floor(cx - r - 1));
    const x1 = Math.min(size - 1, Math.ceil(cx + r + 1));
    const y0 = Math.max(0, Math.floor(cy - r - 1));
    const y1 = Math.min(size - 1, Math.ceil(cy + r + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx, dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const alpha = Math.max(0, Math.min(1, r - dist + 0.5));
        if (alpha > 0) setPixel(x, y, R, G, B, Math.round(alpha * 255));
      }
    }
  }

  // Filled rectangle
  function rect(x0, y0, w, h, R, G, B, A = 255) {
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++)
        setPixel(x, y, R, G, B, A);
  }

  // Rounded rectangle (filled)
  function roundRect(x0, y0, w, h, r, R, G, B) {
    // Fill interior
    rect(x0 + r, y0,     w - 2 * r, h,         R, G, B);
    rect(x0,     y0 + r, r,         h - 2 * r, R, G, B);
    rect(x0 + w - r, y0 + r, r, h - 2 * r, R, G, B);
    // Four corner circles
    circle(x0 + r,         y0 + r,         r, R, G, B);
    circle(x0 + w - r - 1, y0 + r,         r, R, G, B);
    circle(x0 + r,         y0 + h - r - 1, r, R, G, B);
    circle(x0 + w - r - 1, y0 + h - r - 1, r, R, G, B);
  }

  const s = size / 192; // scale factor

  // ── Background: green rounded square ───────────────────────
  const pad = Math.round(0 * s);
  const cr  = Math.round(38 * s);
  roundRect(pad, pad, size - pad * 2, size - pad * 2, cr, 22, 163, 74);

  // ── Draw "BB" in white ─────────────────────────────────────
  // Each letter is hand-drawn as strokes scaled to `s`.
  // B = vertical bar + two bumps on the right

  function drawB(ox, oy, sc) {
    const W  = Math.round(sc);     // pixel unit
    const lw = Math.max(2, Math.round(W * 0.18)); // stroke width

    const h  = Math.round(W * 0.85);  // total letter height
    const bw = Math.round(W * 0.5);   // bump width

    // Vertical bar
    rect(ox, oy, lw, h, 255, 255, 255);

    // Top bump
    const topBumpH = Math.round(h * 0.48);
    // Top horizontal top
    rect(ox, oy, bw, lw, 255, 255, 255);
    // Top horizontal mid
    rect(ox, oy + topBumpH - lw, bw, lw, 255, 255, 255);
    // Top vertical right
    rect(ox + bw - lw, oy, lw, topBumpH, 255, 255, 255);

    // Bottom bump
    const botStart = oy + topBumpH - lw;
    const botH     = h - topBumpH + lw;
    const botBw    = Math.round(bw * 1.1);
    rect(ox, botStart, botBw, lw, 255, 255, 255);
    rect(ox, oy + h - lw, botBw, lw, 255, 255, 255);
    rect(ox + botBw - lw, botStart, lw, botH, 255, 255, 255);
  }

  const letterSize = Math.round(76 * s);
  const totalW     = letterSize * 2 + Math.round(10 * s);
  const startX     = Math.round((size - totalW) / 2);
  const startY     = Math.round((size - Math.round(letterSize * 0.85)) / 2);

  drawB(startX,                       startY, letterSize);
  drawB(startX + letterSize + Math.round(10 * s), startY, letterSize);

  // ── Encode PNG ─────────────────────────────────────────────
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    rows[y * (size * 4 + 1)] = 0;
    buf.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }

  const compressed = zlib.deflateSync(rows, { level: 6 });

  function u32be(n) {
    const b = Buffer.alloc(4); b.writeUInt32BE(n, 0); return b;
  }

  function crc32(data) {
    let c = 0xFFFFFFFF;
    for (const byte of data) {
      c ^= byte;
      for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function chunk(type, data) {
    const t = Buffer.from(type, 'ascii');
    return Buffer.concat([u32be(data.length), t, data, u32be(crc32(Buffer.concat([t, data])))]);
  }

  const IHDR = Buffer.alloc(13);
  IHDR.writeUInt32BE(size, 0);
  IHDR.writeUInt32BE(size, 4);
  IHDR[8] = 8; IHDR[9] = 6; // 8-bit RGBA

  return Buffer.concat([
    Buffer.from([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]),
    chunk('IHDR', IHDR),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = path.join(__dirname, 'icons');
if (!fs.existsSync(dir)) fs.mkdirSync(dir);
fs.writeFileSync(path.join(dir, 'icon-192.png'), makePNG(192));
fs.writeFileSync(path.join(dir, 'icon-512.png'), makePNG(512));
console.log('✅  icons/icon-192.png and icons/icon-512.png generated with BB logo.');
