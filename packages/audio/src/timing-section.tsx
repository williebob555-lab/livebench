import { useBench } from '@livebench/module';
import type { AudioLatency, AudioLevels } from '@livebench/protocol';
import { Segmented, useObservable } from '@livebench/ui';
import { useEffect, useState } from 'react';

const HELP: Record<AudioLatency, string> = {
  low: 'Quick enough to play an instrument through a circuit. Large circuits may crackle.',
  balanced: 'A good choice for most circuits.',
  safe: 'More reserve for large circuits. Sound follows your changes a little later.',
};

/** For the curious, and for finding out why sound breaks up. */
export function TimingSection() {
  const { audio } = useBench();
  const { latency } = useObservable(audio.settings);
  return (
    <details className="audio-details">
      <summary className="lb-section-title">Timing</summary>
      <div className="audio-field">
        <span>Response</span>
        <Segmented<AudioLatency>
          label="Response"
          value={latency}
          onChange={(latency) => audio.change({ latency })}
          options={[
            { value: 'low', label: 'Fast' },
            { value: 'balanced', label: 'Balanced' },
            { value: 'safe', label: 'Steady' },
          ]}
        />
      </div>
      <p className="audio-note">{HELP[latency]}</p>
      <Counters />
    </details>
  );
}

function Counters() {
  const { audio } = useBench();
  const [levels, setLevels] = useState<AudioLevels | null>(null);
  useEffect(() => {
    let shownAt = 0;
    return audio.levels.subscribe(() => {
      if (performance.now() - shownAt < 500) return;
      shownAt = performance.now();
      setLevels(audio.levels.get());
    });
  }, [audio]);
  return (
    <dl className="audio-counters">
      <div title="The simulation could not keep up, so the sound faded out for a moment.">
        <dt>Gaps in the output</dt>
        <dd className="lb-reading">{levels?.underruns ?? 0}</dd>
      </div>
      <div title="Microphone sound that was missing or skipped.">
        <dt>Gaps in the microphone</dt>
        <dd className="lb-reading">{levels?.interruptions ?? 0}</dd>
      </div>
      <div title="Every sound card has its own clock. This difference is corrected all the time.">
        <dt>Clock difference</dt>
        <dd className="lb-reading">{((levels?.driftPpm ?? 0) / 1e4).toFixed(3)}%</dd>
      </div>
    </dl>
  );
}
