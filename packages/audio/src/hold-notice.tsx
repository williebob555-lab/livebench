import { useBench } from '@livebench/module';
import type { AudioHold } from '@livebench/protocol';
import { Button, useObservable } from '@livebench/ui';

const TEXT: Record<AudioHold, { title: string; detail: string }> = {
  feedback: {
    title: 'Stopped a howl',
    detail:
      'Your microphone heard your speakers and the circuit amplified the sound again and again. Lower the volume, move the microphone away or put on headphones.',
  },
  deviceChanged: {
    title: 'Sound moved to other speakers',
    detail:
      'Your microphone is on and can hear them. Check the volume before you turn the sound back on.',
  },
};

/** Shown while the output is silent for safety, until the user lets it continue. */
export function HoldNotice() {
  const { audio } = useBench();
  const hold = useObservable(audio.status)?.hold;
  if (!hold) return null;
  const { title, detail } = TEXT[hold];
  return (
    <div className="audio-hold" role="alert">
      <strong>{title}</strong>
      <p>{detail}</p>
      <Button variant="primary" onClick={audio.resume}>
        Turn sound back on
      </Button>
    </div>
  );
}
