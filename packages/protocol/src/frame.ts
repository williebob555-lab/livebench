import { decodeScopeScreens, type ScopeScreen } from './scope.ts';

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
 *  50  u16  status revision, changes when `circuit.status` does
 *  52  u32  net count N
 *  56  u32  device reading count R
 *  60  u32  tap column count C, all taps together
 *  64  f32  N net voltages, their N means, their N RMS values,
 *           R device readings, their R means, their R RMS values,
 *           then C (min, max) pairs
 *      ...  scope screens until the end, see scope.ts
 *
 * Means and RMS values cover the simulated time since the previous frame, or the instant itself if
 * no time has passed. Audio is much faster than the display, so animations need them.
 *
 * Nets and devices are always those of the newest circuit. After rewinding past an edit, readings
 * of what did not exist yet are NaN.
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
  statusRevision: number;
  netVoltages: Float32Array;
  netMeans: Float32Array;
  netRms: Float32Array;
  deviceReadings: Float32Array;
  deviceMeans: Float32Array;
  deviceRms: Float32Array;
  /** Interleaved (min, max) columns of every tap, in the order the taps were set. */
  tapColumns: Float32Array;
  /** One per scope request, in the order they were set. */
  scopes: ScopeScreen[];
}

export function decodeFrame(data: ArrayBuffer): Frame {
  if (data.byteLength < FRAME_HEADER_BYTES) throw new Error('Frame is shorter than its header');
  const view = new DataView(data);
  if (view.getUint32(0, true) !== FRAME_MAGIC) throw new Error('Not a LiveBench frame');
  const nets = view.getUint32(52, true);
  const readings = view.getUint32(56, true);
  const columns = view.getUint32(60, true);
  const scopesAt = FRAME_HEADER_BYTES + 4 * (3 * nets + 3 * readings + 2 * columns);
  if (data.byteLength < scopesAt) {
    throw new Error(`Frame has ${data.byteLength} bytes, expected at least ${scopesAt}`);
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
    statusRevision: view.getUint16(50, true),
    netVoltages: floats(nets),
    netMeans: floats(nets),
    netRms: floats(nets),
    deviceReadings: floats(readings),
    deviceMeans: floats(readings),
    deviceRms: floats(readings),
    tapColumns: floats(2 * columns),
    scopes: decodeScopeScreens(data, scopesAt),
  };
}
