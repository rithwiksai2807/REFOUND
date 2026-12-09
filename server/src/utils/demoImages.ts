import zlib from 'node:zlib';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Renders a genuine valid 128x128 RGB PNG image buffer for demo & test fixtures.
 */
export function renderPngDataUrl(
  painter: (x: number, y: number, w: number, h: number) => [number, number, number]
): { buffer: Buffer; dataUrl: string } {
  const width = 128;
  const height = 128;
  const rawRows: Buffer[] = [];

  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    row[0] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const [r, g, b] = painter(x, y, width, height);
      const idx = 1 + x * 3;
      row[idx] = r;
      row[idx + 1] = g;
      row[idx + 2] = b;
    }
    rawRows.push(row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type

  const idat = zlib.deflateSync(Buffer.concat(rawRows));
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const buffer = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  return {
    buffer,
    dataUrl: `data:image/png;base64,${buffer.toString('base64')}`,
  };
}

function backpackPainter(variant: 'lost' | 'found') {
  return (x: number, y: number): [number, number, number] => {
    const bg: [number, number, number] = variant === 'lost' ? [242, 241, 236] : [230, 234, 231];
    // Handle arch
    if (y >= 16 && y <= 26 && x >= 50 && x <= 78 && (y <= 20 || x <= 54 || x >= 74)) {
      return [34, 38, 36];
    }
    // Main backpack body
    if (x >= 32 && x <= 96 && y >= 26 && y <= 108) {
      // Top small mountain patch
      if (x >= 56 && x <= 72 && y >= 35 && y <= 44) return [198, 243, 107];
      // Brass zipper line
      if (y >= 60 && y <= 62 && x >= 38 && x <= 90) return [196, 165, 85];
      // Front pocket
      if (x >= 38 && x <= 90 && y >= 63 && y <= 100) return [42, 46, 44];
      return variant === 'lost' ? [28, 31, 30] : [32, 36, 35];
    }
    return bg;
  };
}

function bottlePainter(variant: 'lost' | 'found') {
  return (x: number, y: number): [number, number, number] => {
    const bg: [number, number, number] = variant === 'lost' ? [245, 244, 239] : [234, 236, 234];
    // Loop cap
    if (x >= 54 && x <= 74 && y >= 14 && y <= 28) return [28, 32, 30];
    // Bottle neck
    if (x >= 50 && x <= 78 && y >= 29 && y <= 38) return [185, 190, 194];
    // Cylindrical slate body
    if (x >= 44 && x <= 84 && y >= 39 && y <= 112) {
      // Circular robotics sticker near bottom
      const dx = x - 64;
      const dy = y - 92;
      if (dx * dx + dy * dy <= 49) return [23, 107, 77];
      return variant === 'lost' ? [92, 102, 110] : [86, 95, 102];
    }
    return bg;
  };
}

export const DEMO_IMAGES = {
  backpackLost: renderPngDataUrl(backpackPainter('lost')),
  backpackFound: renderPngDataUrl(backpackPainter('found')),
  bottleLost: renderPngDataUrl(bottlePainter('lost')),
  bottleFound: renderPngDataUrl(bottlePainter('found')),
};
