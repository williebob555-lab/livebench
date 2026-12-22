import { expect, test } from 'vitest';
import { decodeFrame, FRAME_HEADER_BYTES, FRAME_MAGIC } from './frame.ts';

function sample(): ArrayBuffer {
  const data = new ArrayBuffer(FRAME_HEADER_BYTES + 4 * (6 + 3 + 2));
  const view = new DataView(data);
  view.setUint32(0, FRAME_MAGIC, true);
  view.setUint32(4, 7, true);
  view.setFloat64(8, 1.5, true);
  view.setUint8(48, 3);
  view.setUint32(52, 2, true);
  view.setUint32(56, 1, true);
  view.setUint32(60, 1, true);
  new Float32Array(data, FRAME_HEADER_BYTES).set([0, 5, 0, 4, 0, 4.5, 0.25, 0.5, 0.75, -1, 1]);
  return data;
}

test('decodes header and arrays', () => {
  const frame = decodeFrame(sample());
  expect(frame).toMatchObject({ sequence: 7, time: 1.5, playing: true, backward: true });
  expect([...frame.netVoltages]).toEqual([0, 5]);
  expect([...frame.netMeans]).toEqual([0, 4]);
  expect([...frame.netRms]).toEqual([0, 4.5]);
  expect([...frame.deviceReadings]).toEqual([0.25]);
  expect([...frame.deviceMeans]).toEqual([0.5]);
  expect([...frame.deviceRms]).toEqual([0.75]);
  expect([...frame.tapColumns]).toEqual([-1, 1]);
  expect(frame.scopes).toEqual([]);
});

test('rejects data of the wrong length or kind', () => {
  expect(() => decodeFrame(sample().slice(0, -4))).toThrow('expected');
  expect(() => decodeFrame(new ArrayBuffer(FRAME_HEADER_BYTES))).toThrow('Not a LiveBench frame');
});
