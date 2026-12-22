import { useBench } from '@livebench/module';
import type { AudioLevels } from '@livebench/protocol';
import { Switch, useObservable } from '@livebench/ui';
import { useEffect } from 'react';
import { DeviceSelect } from './device-select.tsx';
import { Fader } from './fader.tsx';
import { LevelMeter } from './level-meter.tsx';
import { StreamLine } from './stream-line.tsx';
import { useReading } from './use-reading.ts';

export const readInput = (levels: AudioLevels) => levels.input;

export function InputSection() {
  const { audio } = useBench();
  const { inputAllowed, inputGainDb } = useObservable(audio.settings);
  return (
    <section aria-labelledby="audio-input-title">
      <h4 id="audio-input-title" className="lb-section-title">
        Microphone
      </h4>
      <div className="audio-field">
        <span>Use my microphone</span>
        <Switch
          label="Use my microphone"
          checked={inputAllowed}
          onChange={(inputAllowed) => audio.change({ inputAllowed })}
        />
      </div>
      {inputAllowed ? (
        <LiveInput gain={inputGainDb} />
      ) : (
        <p className="audio-note">
          Off. Turn it on to send your voice or an instrument through a circuit. Sound stays on this
          computer and is never saved.
        </p>
      )}
    </section>
  );
}

function LiveInput({ gain }: { gain: number }) {
  const { audio } = useBench();
  const status = useObservable(audio.status);
  // The level shows as long as this panel is open, before any circuit uses the microphone.
  useEffect(() => audio.monitorInput(), [audio]);
  return (
    <>
      <div className="audio-row">
        <DeviceSelect direction="input" />
      </div>
      <StreamLine direction="input" idle="Opening the microphone…" />
      <LevelMeter label="Microphone level" read={readInput} hot={-12} clip={-1} />
      <Fader
        label="Gain"
        value={gain}
        min={-20}
        max={40}
        home={0}
        onChange={(inputGainDb) => audio.change({ inputGainDb })}
      />
      <InputAdvice feedbackRisk={status?.feedbackRisk ?? false} />
    </>
  );
}

export function InputAdvice({ feedbackRisk }: { feedbackRisk: boolean }) {
  const state = useReading((levels) =>
    levels.input.clipped ? 'clipped' : levels.inputHolding ? 'holding' : 'idle',
  );
  if (state === 'clipped') {
    return (
      <p className="audio-note" data-tone="danger">
        Too loud for the microphone. Move away from it, or turn down its level in your system's
        sound settings. The gain here cannot repair it.
      </p>
    );
  }
  if (state === 'holding') {
    return (
      <p className="audio-note">
        Time is not at normal speed, so the circuit hears the last two seconds over and over.
      </p>
    );
  }
  if (feedbackRisk) {
    return (
      <p className="audio-note" data-tone="caution">
        The microphone can hear your speakers, and together they can howl. Headphones prevent it. If
        it starts, the sound stops by itself.
      </p>
    );
  }
  return null;
}
