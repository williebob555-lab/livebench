import { useBench } from '@livebench/module';
import { Switch, useObservable } from '@livebench/ui';
import { useEffect } from 'react';
import { Body } from './body.tsx';
import { DeviceSelect } from './device-select.tsx';
import { Face, FullScaleField } from './face.tsx';
import { Fader } from './fader.tsx';
import { InputAdvice, readInput } from './input-section.tsx';
import { LevelMeter } from './level-meter.tsx';
import { StreamLine } from './stream-line.tsx';
import { usePart } from './use-part.ts';

/** The microphone as a device on the bench. */
export function MicrophoneFace({ partId }: { partId: string }) {
  const { audio } = useBench();
  const { inputAllowed, inputGainDb } = useObservable(audio.settings);
  const status = useObservable(audio.status);
  const controls = usePart(partId);
  // Shows the level before the circuit runs, so it can be set in advance.
  useEffect(() => (inputAllowed ? audio.monitorInput() : undefined), [audio, inputAllowed]);
  if (!controls) return null;
  return (
    <Face
      controls={controls}
      title="Microphone"
      body={<Body type="audio-input" />}
      actions={
        <Switch
          label="Use my microphone"
          checked={inputAllowed}
          onChange={(inputAllowed) => audio.change({ inputAllowed })}
        />
      }
    >
      <DeviceSelect direction="input" />
      <LevelMeter label="Microphone level" read={readInput} hot={-12} clip={-1} />
      <Fader
        label="Gain"
        value={inputGainDb}
        min={-20}
        max={40}
        home={0}
        onChange={(inputGainDb) => audio.change({ inputGainDb })}
      />
      <FullScaleField controls={controls} />
      <div className="audio-message">
        {!inputAllowed ? (
          <p className="audio-note">Off. The switch at the top turns your microphone on.</p>
        ) : status?.input.state === 'running' && !status.input.substitute ? (
          <InputAdvice feedbackRisk={status.feedbackRisk} />
        ) : (
          <StreamLine direction="input" idle="Opening the microphone…" />
        )}
      </div>
    </Face>
  );
}
