import { FRAME_HEADER_BYTES, FRAME_MAGIC, type FromCore, type ToCore } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { CoreClient, type CorePort } from './core-client.ts';

class TestPort implements CorePort {
  sent: ToCore[] = [];
  onmessage: CorePort['onmessage'] = null;
  postMessage(message: ToCore) {
    this.sent.push(message);
  }
  close() {}
  reply(data: FromCore) {
    this.onmessage?.({ data } as MessageEvent<FromCore>);
  }
}

test('matches answers to requests', async () => {
  const client = new CoreClient();
  const port = new TestPort();
  client.connect(port);
  const first = client.request('transport.pause', {});
  const second = client.request('core.info', {});
  port.reply({ kind: 'result', id: 2, value: { version: '1', target: 'x' } });
  port.reply({
    kind: 'error',
    id: 1,
    error: { code: 'no-circuit', message: 'No circuit', devices: [], nets: [] },
  });
  await expect(second).resolves.toEqual({ version: '1', target: 'x' });
  await expect(first).rejects.toMatchObject({ info: { code: 'no-circuit' } });
});

test('keeps at most one frame request in flight', () => {
  const client = new CoreClient();
  const port = new TestPort();
  client.connect(port);
  client.requestFrame();
  client.requestFrame();
  expect(port.sent).toEqual([{ kind: 'frame' }]);
});

test('fails open requests when the core stops, and works again after a restart', async () => {
  const client = new CoreClient();
  client.connect(new TestPort());
  const lost = client.request('transport.pause', {});
  client.disconnect('restarting');
  await expect(lost).rejects.toMatchObject({ info: { code: 'core-stopped' } });
  await expect(client.request('transport.pause', {})).rejects.toThrow('not running');
  client.connect(new TestPort());
  expect(client.status.get()).toBe('ready');
});

test('stops passing on equal frames until something can have changed', async () => {
  const client = new CoreClient();
  const port = new TestPort();
  client.connect(port);
  let seen = 0;
  client.frame.subscribe(() => seen++);
  let sequence = 0;
  const receive = (time: number, count: number) => {
    seen = 0;
    for (let index = 0; index < count; index++) {
      const data = new ArrayBuffer(FRAME_HEADER_BYTES);
      const view = new DataView(data);
      view.setUint32(0, FRAME_MAGIC, true);
      view.setUint32(4, sequence++, true);
      view.setFloat64(8, time, true);
      port.reply({ kind: 'frame', data });
    }
    return seen;
  };
  expect(receive(1, 200)).toBeLessThan(100);
  expect(receive(1, 10)).toBe(0);
  expect(receive(2, 1)).toBe(1);
  receive(2, 200);
  void client.request('audio.levels', {});
  expect(receive(2, 10)).toBe(0);
  void client.request('transport.pause', {});
  expect(receive(2, 10)).toBe(10);
});
