import { useBench } from '@livebench/module';
import { type AudioLevels, SAFETY_LIMITS, type SafetyLevel, SILENT_DB } from '@livebench/protocol';
import { Button, IconButton, Segmented, useObservable } from '@livebench/ui';
import { Volume2, VolumeX } from 'lucide-react';
import { toDecibels } from './decibels.ts';
import { DeviceSelect } from './device-select.tsx';
import { Fader } from './fader.tsx';
import { LevelMeter } from './level-meter.tsx';
import { StreamLine } from './stream-line.tsx';
import { useReading } from './use-reading.ts';

export const readOutput = (levels: AudioLevels) => levels.output;

export function OutputSection() {
  const { audio } = useBench();
  const settings = useObservable(audio.settings);
  const limits = SAFETY_LIMITS[settings.safety];
  return (
    <section aria-labelledby="audio-output-title">
      <h4 id="audio-output-title" className="lb-section-title">
        Speakers
      </h4>
      <div className="audio-row">
        <DeviceSelect direction="output" />
        <IconButton
          title={settings.muted ? 'Turn sound on' : 'Mute'}
          description="Silences LiveBench only. The circuit keeps running."
          aria-pressed={settings.muted}
          onClick={() => audio.change({ muted: !settings.muted })}
        >
          {settings.muted ? <VolumeX /> : <Volume2 />}
        </IconButton>
      </div>
      <StreamLine direction="output" idle="Opens when a circuit makes sound." />
      <LevelMeter
        label="Output level"
        read={readOutput}
        hot={limits.sustained}
        clip={limits.ceiling}
      />
      <Fader
        label="Volume"
        value={settings.volumeDb}
        min={SILENT_DB}
        max={0}
        home={-20}
        onChange={(volumeDb) => audio.change({ volumeDb })}
      />
      <div className="audio-field">
        <span>Loudness limit</span>
        <Segmented<SafetyLevel>
          label="Loudness limit"
          value={settings.safety}
          onChange={(safety) => audio.change({ safety })}
          options={[
            { value: 'gentle', label: 'Gentle' },
            { value: 'standard', label: 'Standard' },
            { value: 'fullRange', label: 'Full' },
          ]}
        />
      </div>
      <Protection />
      <Button onClick={audio.playTestSound}>Play test sound</Button>
    </section>
  );
}

/** What the last stage before the sound card is doing to the signal, and why that matters. */
export function Protection() {
  const state = useReading((levels) => {
    if (Math.max(...levels.output.dc.map(Math.abs)) > 0.05) return 'dc';
    const reduction = toDecibels(levels.output.reduction);
    return reduction < -0.5 ? Math.round(reduction) : 'idle';
  });
  if (state === 'dc') {
    return (
      <p className="audio-note" data-tone="caution">
        The circuit sends a steady voltage to the speaker. It is removed here. On a real bench it
        would push the cone to one side and heat the coil, which is why amplifiers have an output
        capacitor.
      </p>
    );
  }
  if (typeof state === 'number') {
    return (
      <p className="audio-note" data-tone="caution">
        Holding back <span className="lb-reading">{-state} dB</span>. The circuit is louder than
        your limit allows.
      </p>
    );
  }
  return (
    <p className="audio-note">
      Sudden peaks, long loud sounds and steady voltages are held back, even if a circuit fails.
    </p>
  );
}
