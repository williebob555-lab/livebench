import { useBench } from '@livebench/module';
import type { AudioDevice, DeviceKind } from '@livebench/protocol';
import { useObservable } from '@livebench/ui';
import { Cable, ChevronDown, Headphones, Headset, Mic, Monitor, Speaker } from 'lucide-react';

const ICONS: Record<DeviceKind, typeof Speaker> = {
  speakers: Speaker,
  headphones: Headphones,
  headset: Headset,
  microphone: Mic,
  line: Cable,
  digital: Monitor,
  unknown: Cable,
};

const DEFAULT = '';

/** Chooses a sound device. A chosen device that is unplugged stays listed, and is used again when it returns. */
export function DeviceSelect({ direction }: { direction: 'output' | 'input' }) {
  const { audio } = useBench();
  const status = useObservable(audio.status);
  const choice = useObservable(audio.settings)[direction];
  const devices = status?.devices[direction === 'output' ? 'outputs' : 'inputs'] ?? [];
  const isMissing = choice.id !== null && !devices.some((device) => device.id === choice.id);
  const fallback = direction === 'output' ? 'speaker' : 'microphone';
  const Icon = iconOf(status?.[direction].device, direction);

  const choose = (id: string) => {
    const name = devices.find((device) => device.id === id)?.name ?? null;
    audio.change({ [direction]: id === DEFAULT ? { id: null, name: null } : { id, name } });
  };
  return (
    <span className="audio-device">
      <Icon aria-hidden />
      <select
        aria-label={direction === 'output' ? 'Speakers or headphones' : 'Microphone or line input'}
        value={choice.id ?? DEFAULT}
        onChange={(event) => choose(event.target.value)}
        onPointerDown={audio.findDevices}
      >
        <option value={DEFAULT}>{defaultLabel(devices, fallback)}</option>
        {devices.map((device) => (
          <option key={device.id} value={device.id}>
            {device.name}
          </option>
        ))}
        {isMissing && choice.id && (
          <option value={choice.id}>{choice.name ?? 'Chosen device'} (not connected)</option>
        )}
      </select>
      <ChevronDown aria-hidden className="audio-chevron" />
    </span>
  );
}

const iconOf = (device: AudioDevice | null | undefined, direction: 'output' | 'input') =>
  device && device.kind !== 'unknown' ? ICONS[device.kind] : direction === 'output' ? Speaker : Mic;

function defaultLabel(devices: AudioDevice[], fallback: string): string {
  const current = devices.find((device) => device.isDefault);
  return current ? `System default (${current.name})` : `System default ${fallback}`;
}
