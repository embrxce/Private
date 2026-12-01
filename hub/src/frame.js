// Turns `screencap` raw output into a small JPEG for the phone.
// Raw capture skips PNG encoding on the device (the slow part), and a
// downscaled JPEG is ~20x smaller than a full-size PNG over the network.
import sharp from 'sharp';

/**
 * Raw screencap layout: little-endian u32 width, height, pixel format
 * [, colour space on Android 9+], then width*height*4 bytes of RGBA.
 * @param {Buffer} buf
 */
export function parseRawScreencap(buf) {
  if (!buf || buf.length < 12) throw new Error('empty screencap');
  const width = buf.readUInt32LE(0);
  const height = buf.readUInt32LE(4);
  const pixels = width * height * 4;
  if (!width || !height || width > 8192 || height > 8192) throw new Error('bad screencap header');
  const header = buf.length - pixels;
  if (header !== 12 && header !== 16) throw new Error(`unexpected screencap size (header ${header})`);
  return { width, height, data: buf.subarray(header) };
}

/** @returns {Promise<{jpeg: Buffer, width: number, height: number}>} device size, not output size */
export async function rawToJpeg(buf, { maxWidth = 540, quality = 60 } = {}) {
  const { width, height, data } = parseRawScreencap(buf);
  const jpeg = await sharp(data, { raw: { width, height, channels: 4 } })
    .removeAlpha()
    .resize({ width: Math.min(maxWidth, width), withoutEnlargement: true})
    .jpeg({ quality, mozjpeg: false, chromaSubsampling: '4:2:0' })
    .toBuffer();
  return { jpeg, width, height };
}
