import { useBench, useSetting } from '@livebench/module';
import { IconButton, Segmented, Switch, useObservable } from '@livebench/ui';
import { Play } from 'lucide-react';
import { Fader } from '../fader.tsx';
import { playerOf } from './bench-sounds.ts';
import type { Happening } from './moments.ts';
import { microphoneHears } from './player.ts';
import { MOMENTS, type Moment, VERSIONS, type Version } from './recipes.ts';
import {
  benchChoices,
  benchSoundsOn,
  benchVolume,
  type Choice,
  choiceOf,
  commonChoice,
  QUIETEST_DB,
  USUAL_DB,
} from './settings.ts';

const TITLES: Record<Moment, string> = {
  place: 'Put down a part',
  remove: 'Take a part away',
  connect: 'Connect a wire or probe',
  disconnect: 'Disconnect a wire or probe',
  plug: 'Plug into a breadboard',
  switch: 'Flip a switch',
  button: 'Press a button',
  burnt: 'A part burns out',
  burst: 'A capacitor bursts',
  blown: 'A fuse or lamp blows',
  passed: 'Challenge passed',
  notPassed: 'Challenge not passed yet',
  bought: 'Buy equipment',
  continuity: 'Multimeter finds a connection',
};

/** What to play to show a sound with all it can do. */
const SAMPLES: Partial<Record<Moment, Happening[]>> = {
  place: [
    { moment: 'place', detail: { weight: 'light' } },
    { moment: 'place', detail: { weight: 'heavy' } },
  ],
  switch: [
    { moment: 'switch', detail: { way: 'on' } },
    { moment: 'switch', detail: { way: 'off' } },
  ],
  button: [
    { moment: 'button', detail: { way: 'on' } },
    { moment: 'button', detail: { way: 'off' } },
  ],
};

const NAMES: Record<Choice, string> = { real: 'Real', soft: 'Soft', tuned: 'Tuned', off: 'Off' };
const OPTIONS = [...VERSIONS, 'off' as const].map((value) => ({ value, label: NAMES[value] }));

/** The sounds of working on the bench: whether, how loud, and which version of each. */
export function BenchSection() {
  const bench = useBench();
  const player = playerOf(bench);
  const [on, setOn] = useSetting(bench.settings, benchSoundsOn);
  const [volume, setVolume] = useSetting(bench.settings, benchVolume);
  const [choices, setChoices] = useSetting(bench.settings, benchChoices);
  const { muted } = useObservable(bench.audio.settings);
  const heard = microphoneHears(useObservable(bench.audio.status));

  const listen = (moment: Moment, choice: Choice) => {
    if (choice === 'off') return;
    for (const [index, sample] of (SAMPLES[moment] ?? [{ moment }]).entries()) {
      player.audition(sample, choice as Version, index * 0.4);
    }
  };
  const choose = (moment: Moment, choice: Choice) => {
    setChoices({ ...choices, [moment]: choice });
    listen(moment, choice);
  };
  const chooseAll = (choice: Choice) => {
    setChoices(Object.fromEntries(MOMENTS.map((moment) => [moment, choice])));
    listen('place', choice);
  };

  return (
    <div className="audio-settings">
      <div className="settings-row">
        <div>
          <span>Sounds of the bench</span>
          <p>Short sounds for placing, wiring and switching, and for parts that are destroyed.</p>
        </div>
        <Switch label="Sounds of the bench" checked={on} onChange={setOn} />
      </div>
      {on && (
        <>
          {muted && (
            <p className="audio-note">Silent now, because the sound of LiveBench is off.</p>
          )}
          {!muted && heard && (
            <p className="audio-note" data-tone="caution">
              Silent while the microphone is on, so that your circuit does not hear them. With
              headphones they keep playing.
            </p>
          )}
          <Fader
            label="Bench level"
            value={volume}
            min={QUIETEST_DB}
            max={0}
            home={USUAL_DB}
            onChange={setVolume}
            onRelease={() => listen('place', choiceOf(choices, 'place'))}
          />
          <div className="audio-field">
            <span>All sounds</span>
            <Segmented<Choice | ''>
              label="All sounds"
              value={commonChoice(choices) ?? ''}
              onChange={(choice) => choice && chooseAll(choice)}
              options={OPTIONS}
            />
          </div>
          <p className="audio-note">
            Real is made from the materials, soft is dampened, and tuned uses notes. Choosing one
            plays it.
          </p>
          <ul className="audio-sounds">
            {MOMENTS.map((moment) => (
              <li key={moment} className="audio-field">
                <IconButton
                  title={`Listen to: ${TITLES[moment]}`}
                  disabled={choiceOf(choices, moment) === 'off'}
                  onClick={() => listen(moment, choiceOf(choices, moment))}
                >
                  <Play />
                </IconButton>
                <span>{TITLES[moment]}</span>
                <Segmented<Choice>
                  label={TITLES[moment]}
                  value={choiceOf(choices, moment)}
                  onChange={(choice) => choose(moment, choice)}
                  options={OPTIONS}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
