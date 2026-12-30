/**
 * generate-icons.js
 * Run once with:  node generate-icons.js
 *
 * Creates icons/icon-192.png and icons/icon-512.png using only the
 * built-in `canvas` module available in Node 18+ (via node-canvas if
 * installed) or falls back to writing a minimal valid PNG from scratch.
 *
 * We use a pure-JS PNG encoder so there are zero npm dependencies.
 */

const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');

function makePNG(size) {
  const bg   = { r: 22,  g: 163, b: 74  };   // green-600
  const fg   = { r: 255, g: 255, b: 255 };   // white

  // ── pixel buffer (RGBA) ──────────────────────────────────────
  const buf = Buffer.alloc(size * size * 4);

  // Helper: draw a filled circle
  function circle(cx, cy, r, color) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - cx, dy = y - cy;
        if (dx*dx + dy*dy <= r*r) {
          const i = (y * size + x) * 4;
          buf[i]   = color.r;
          buf[i+1] = color.g;
          buf[i+2] = color.b;
          buf[i+3] = 255;
        }
      }
    }
  }

  // Helper: draw a filled axis-aligned rect
  function rect(x0, y0, w, h, color) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const i = (y * size + x) * 4;
        buf[i]   = color.r;
        buf[i+1] = color.g;
        buf[i+2] = color.b;
        buf[i+3] = 255;
      }
    }
  }

  // Background circle (whole canvas rounded)
  const half = size / 2;
  circle(half, half, half, bg);

  // ₱ symbol approximation using rectangles
  // Scale factor
  const s = size / 192;

  // Vertical bar of ₱
  const barW  = Math.round(14 * s);
  const barH  = Math.round(100 * s);
  const barX  = Math.round(half - barW / 2);
  const barY  = Math.round(half - barH / 2);
  rect(barX, barY, barW, barH, fg);

  // Two horizontal stripes across the P
  const stripeW = Math.round(60 * s);
  const stripe1Y = Math.round(half - 10 * s);
  const stripe2Y = Math.round(half + 8  * s);
  const stripeH  = Math.round(10 * s);
  const stripeX  = Math.round(half - 30 * s);
  rect(stripeX, stripe1Y, stripeW, stripeH, fg);
  rect(stripeX, stripe2Y, stripeW, stripeH, fg);

  // P bowl (arc approximation with circles)
  const bowlR  = Math.round(26 * s);
  const bowlCX = Math.round(half + 14 * s);
  const bowlCY = Math.round(half - 20 * s);
  circle(bowlCX, bowlCY, bowlR, fg);
  // Hollow inside
  circle(bowlCX, bowlCY, bowlR - Math.round(10 * s), bg);
  // Cover left half of hollow gap with background
  rect(barX - 1, Math.round(bowlCY - bowlR), barW + 1, bowlR * 2, fg);
  // Re-hollow
  circle(bowlCX, bowlCY, bowlR - Math.round(10 * s), bg);
  // Cover anything that blew left of bar
  rect(0, 0, barX, size, bg);
  // Redraw bar
  rect(barX, barY, barW, barH, fg);

  // ── encode as PNG ─────────────────────────────────────────────
  // PNG filter: use "None" (0) for every row → simplest valid filter
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    rows[y * (size * 4 + 1)] = 0; // filter byte
    buf.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }

  const compressed = zlib.deflateSync(rows, { level: 6 });

  function u32be(n) {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n, 0);
    return b;
  }

  function chunk(type, data) {
    const typeB = Buffer.from(type, 'ascii');
    const len   = u32be(data.length);
    const crc   = crc32(Buffer.concat([typeB, data]));
    return Buffer.concat([len, typeB, data, u32be(crc)]);
  }

  function crc32(buf) {
    let crc = 0xFFFFFFFF;
    for (const byte of buf) {
      crc ^= byte;
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
      }
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  const IHDR = Buffer.alloc(13);
  IHDR.writeUInt32BE(size, 0);
  IHDR.writeUInt32BE(size, 4);
  IHDR[8] = 8;  // bit depth
  IHDR[9] = 2;  // colour type: RGB  — wait, we have 4 channels → use 6 (RGBA)
  IHDR[9] = 6;
  // rest are 0 (deflate, adaptive filter, non-interlaced)

  return Buffer.concat([
    Buffer.from([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]), // PNG signature
    chunk('IHDR', IHDR),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── write both sizes ────────────────────────────────────────────

const dir = path.join(__dirname, 'icons');
if (!fs.existsSync(dir)) fs.mkdirSync(dir);

fs.writeFileSync(path.join(dir, 'icon-192.png'), makePNG(192));
fs.writeFileSync(path.join(dir, 'icon-512.png'), makePNG(512));

console.log('✅  icons/icon-192.png and icons/icon-512.png generated.');
