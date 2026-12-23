import { useBench } from '@livebench/module';
import { type AudioLevels, SAFETY_LIMITS, SILENT_DB } from '@livebench/protocol';
import { formatQuantity, IconButton, Segmented, useObservable } from '@livebench/ui';
import { Volume2, VolumeX } from 'lucide-react';
import { Cone } from './cone.tsx';
import { Face, FullScaleField } from './face.tsx';
import { Fader } from './fader.tsx';
import { HoldNotice } from './hold-notice.tsx';
import { LevelMeter } from './level-meter.tsx';
import { Protection, readOutput } from './output-section.tsx';
import { StreamLine } from './stream-line.tsx';
import { usePart } from './use-part.ts';
import { useReading } from './use-reading.ts';

/** The computer's speakers as a device on the bench. */
export function SpeakerFace({ partId }: { partId: string }) {
  const { audio } = useBench();
  const slot = useSlot(partId);
  const settings = useObservable(audio.settings);
  const status = useObservable(audio.status);
  const controls = usePart(partId);
  if (!controls) return null;
  const { part, values, set } = controls;
  const muted = values.muted === true;
  const limits = SAFETY_LIMITS[settings.safety];
  const isTrouble = status?.output.problem || status?.output.substitute;
  return (
    <Face
      controls={controls}
      title="Speakers"
      body={<Cone slot={slot} muted={muted} />}
      actions={
        <>
          <InputLevel slot={slot} fullScale={Number(values.full_scale)} />
          <IconButton
            title={muted ? `Unmute ${part.name}` : `Mute ${part.name}`}
            description="Silences this output. The circuit keeps running."
            aria-pressed={muted}
            onClick={() => set('mute', 'muted', !muted)}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </IconButton>
        </>
      }
    >
      <LevelMeter
        label="Output level"
        read={readOutput}
        hot={limits.sustained}
        clip={limits.ceiling}
      />
      <Fader
        label="Volume of this computer's sound"
        value={settings.volumeDb}
        min={SILENT_DB}
        max={0}
        home={-20}
        onChange={(volumeDb) => audio.change({ volumeDb })}
      />
      {status?.hold ? (
        <HoldNotice />
      ) : (
        <>
          <FullScaleField controls={controls} />
          <div className="audio-field">
            <span>Side</span>
            <Segmented
              label={`Side of ${part.name}`}
              value={String(values.side)}
              onChange={(side) => set('side', 'side', side)}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'both', label: 'Both' },
                { value: 'right', label: 'Right' },
              ]}
            />
          </div>
          <div className="audio-message">
            {isTrouble ? <StreamLine direction="output" idle="" /> : <Protection />}
          </div>
        </>
      )}
    </Face>
  );
}

/** The place of this output in the levels that the core reports. */
function useSlot(partId: string): number {
  const { live } = useBench();
  const devices = useObservable(live)?.compiled.netlist.devices ?? [];
  return devices
    .filter((device) => device.model === 'audio_output')
    .findIndex((device) => device.id === partId);
}

/** The true peak voltage at this output, before volume and protection. */
function InputLevel({ slot, fullScale }: { slot: number; fullScale: number }) {
  const peak = useReading((levels: AudioLevels) => {
    const value = levels.output.sourcePeak[slot] ?? 0;
    return value > 1e-4 ? Number(value.toPrecision(2)) : 'idle';
  });
  if (peak === 'idle') return null;
  return <span className="lb-reading">{formatQuantity(peak * fullScale, 'V', 2)} peak</span>;
}
