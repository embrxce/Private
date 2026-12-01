import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { parseRawScreencap, rawToJpeg } from '../src/frame.js';

function raw(w, h, header = 16) {
  const buf = Buffer.alloc(header + w * h * 4, 0x80);
  buf.writeUInt32LE(w, 0);
  buf.writeUInt32LE(h, 4);
  buf.writeUInt32LE(1, 8);
  return buf;
}

test('parses 12- and 16-byte raw headers', () => {
  assert.equal(parseRawScreencap(raw(4, 2, 16)).data.length, 32);
  assert.equal(parseRawScreencap(raw(4, 2, 12)).width, 4);
  assert.throws(() => parseRawScreencap(Buffer.alloc(5)));
  assert.throws(() => parseRawScreencap(raw(4, 2, 20)));
});

test('downscales to a small JPEG and reports device size', async () => {
  const { jpeg, width, height } = await rawToJpeg(raw(1080, 2400), { maxWidth: 540 });
  assert.equal(width, 1080);
  assert.equal(height, 2400);
  const meta = await sharp(jpeg).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(meta.width, 540);
  assert.equal(meta.height, 1200);
});
