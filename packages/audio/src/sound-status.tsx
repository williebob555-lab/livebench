import { useBench } from '@livebench/module';
import { useObservable } from '@livebench/ui';
import { Mic, Volume2, VolumeX } from 'lucide-react';
import { formatDecibels } from './decibels.ts';

/** Whether sound can be heard and whether the microphone is live, always in view. */
export function SoundStatus() {
  const { audio, runCommand } = useBench();
  const status = useObservable(audio.status);
  const { muted, volumeDb } = useObservable(audio.settings);
  if (!status) return null;
  const problem = status.output.problem ?? status.input.problem;
  const text = status.hold
    ? 'Sound stopped for safety'
    : problem
      ? 'Sound needs attention'
      : muted
        ? 'Muted'
        : formatDecibels(volumeDb);
  const isSilent = muted || status.hold !== null;
  return (
    <button
      type="button"
      className="status-item audio-status"
      data-tone={status.hold || problem ? 'problem' : undefined}
      title={problem?.message ?? 'Open the sound settings'}
      onClick={() => runCommand('app.settings')}
    >
      {status.input.state === 'running' && (
        <span className="audio-live">
          <Mic aria-hidden /> Microphone on
        </span>
      )}
      {isSilent ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />} {text}
    </button>
  );
}
