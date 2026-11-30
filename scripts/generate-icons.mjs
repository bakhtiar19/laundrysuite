import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

// Minimal pure-Node PNG encoder (RGBA)
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const cornerRadius = maskable ? 0 : size * 0.22;
  const scale = maskable ? 0.72 : 0.88;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Rounded rect mask
      let inside = true;
      if (!maskable && cornerRadius > 0) {
        const dx = Math.max(cornerRadius - x, 0, x - (size - 1 - cornerRadius));
        const dy = Math.max(cornerRadius - y, 0, y - (size - 1 - cornerRadius));
        if (dx * dx + dy * dy > cornerRadius * cornerRadius) {
          inside = false;
        }
      }
      if (!inside) {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
        continue;
      }

      // Teal-blue gradient background (#0284c7 -> #0d9488)
      const t = (x + y) / (2 * size);
      let r = Math.round(2 + t * 11);
      let g = Math.round(132 + t * 16);
      let b = Math.round(199 - t * 63);

      // Washing machine / drum motif in center
      const nx = (x - cx) / (size * scale * 0.5);
      const ny = (y - cy) / (size * scale * 0.5);

      // Outer rounded white body
      const bodyW = 0.68;
      const bodyH = 0.76;
      const bodyR = 0.14;
      const bx = Math.max(Math.abs(nx) - (bodyW - bodyR), 0);
      const by = Math.max(Math.abs(ny) - (bodyH - bodyR), 0);
      const inBody = bx * bx + by * by <= bodyR * bodyR;

      if (inBody) {
        r = 255;
        g = 255;
        b = 255;

        // Top control bar line
        if (ny > -0.52 && ny < -0.46 && Math.abs(nx) < 0.54) {
          r = 14;
          g = 165;
          b = 233;
        }

        // Control dots
        const dot1 = Math.hypot(nx - 0.36, ny + 0.61) < 0.055;
        const dot2 = Math.hypot(nx - 0.21, ny + 0.61) < 0.055;
        if (dot1 || dot2) {
          r = 13;
          g = 148;
          b = 136;
        }

        // Drum outer ring
        const drumDist = Math.hypot(nx, ny - 0.1);
        if (drumDist < 0.42 && drumDist > 0.31) {
          r = 2;
          g = 132;
          b = 199;
        } else if (drumDist <= 0.31) {
          // Water wave inside drum
          const wave = Math.sin(nx * 5) * 0.05 + 0.06;
          if (ny - 0.1 > wave) {
            r = 56;
            g = 189;
            b = 248;
          } else {
            r = 224;
            g = 242;
            b = 254;
          }
        }
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
  return encodePNG(size, size, buf);
}

fs.writeFileSync(path.join(outDir, 'icon-192.png'), drawIcon(192, false));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), drawIcon(512, false));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), drawIcon(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), drawIcon(180, false));
console.log('Generated PWA icons in public/icons');
