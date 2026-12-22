import { useBench } from '@livebench/module';
import { useObservable } from '@livebench/ui';

/** One line under a device: what it is doing, or what is wrong and what to do about it. */
export function StreamLine({ direction, idle }: { direction: 'output' | 'input'; idle: string }) {
  const { audio } = useBench();
  const status = useObservable(audio.status);
  const settings = useObservable(audio.settings);
  if (!status) return <p className="audio-note">Connecting to the sound system…</p>;
  const stream = status[direction];
  if (stream.problem) {
    return (
      <p className="audio-note" data-tone="danger" role="alert">
        {stream.problem.message}
      </p>
    );
  }
  if (stream.substitute && stream.device) {
    return (
      <p className="audio-note" data-tone="caution">
        {settings[direction].name ?? 'Your device'} is not connected. Using {stream.device.name}{' '}
        until it returns.
      </p>
    );
  }
  if (stream.state !== 'running') return <p className="audio-note">{idle}</p>;
  return (
    <p className="audio-note">
      Running at <span className="lb-reading">{stream.sampleRate / 1000} kHz</span>
    </p>
  );
}
