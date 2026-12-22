/**
 * Binary layout of a frame, little-endian:
 *
 *   0  u32  magic 'LBF1'
 *   4  u32  sequence
 *   8  f64  simulated time
 *  16  f64  history start
 *  24  f64  history end
 *  32  f64  requested speed (simulated seconds per real second)
 *  40  f64  achieved speed
 *  48  u8   flags: bit 0 playing, bit 1 backward
 *  52  u32  net count N
 *  56  u32  device reading count R
 *  60  u32  tap column count C, all taps together
 *  64  f32  N net voltages, R device readings, then C (min, max) pairs
 */
export const FRAME_MAGIC = 0x3146424c;
export const FRAME_HEADER_BYTES = 64;

export interface Frame {
  sequence: number;
  time: number;
  historyStart: number;
  historyEnd: number;
  requestedSpeed: number;
  achievedSpeed: number;
  playing: boolean;
  backward: boolean;
  netVoltages: Float32Array;
  deviceReadings: Float32Array;
  /** Interleaved (min, max) columns of every tap, in the order the taps were set. */
  tapColumns: Float32Array;
}

export function decodeFrame(data: ArrayBuffer): Frame {
  if (data.byteLength < FRAME_HEADER_BYTES) throw new Error('Frame is shorter than its header');
  const view = new DataView(data);
  if (view.getUint32(0, true) !== FRAME_MAGIC) throw new Error('Not a LiveBench frame');
  const nets = view.getUint32(52, true);
  const readings = view.getUint32(56, true);
  const columns = view.getUint32(60, true);
  const expected = FRAME_HEADER_BYTES + 4 * (nets + readings + 2 * columns);
  if (data.byteLength !== expected) {
    throw new Error(`Frame has ${data.byteLength} bytes, expected ${expected}`);
  }
  const flags = view.getUint8(48);
  let offset = FRAME_HEADER_BYTES;
  const floats = (count: number) => {
    const values = new Float32Array(data, offset, count);
    offset += 4 * count;
    return values;
  };
  return {
    sequence: view.getUint32(4, true),
    time: view.getFloat64(8, true),
    historyStart: view.getFloat64(16, true),
    historyEnd: view.getFloat64(24, true),
    requestedSpeed: view.getFloat64(32, true),
    achievedSpeed: view.getFloat64(40, true),
    playing: (flags & 1) !== 0,
    backward: (flags & 2) !== 0,
    netVoltages: floats(nets),
    deviceReadings: floats(readings),
    tapColumns: floats(2 * columns),
  };
}
