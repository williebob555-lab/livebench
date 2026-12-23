import { useBench, useSetting } from '@livebench/module';
import { Button, Switch, useObservable } from '@livebench/ui';
import { useEffect } from 'react';
import { Fader } from '../fader.tsx';
import { SCENES, type Scene } from './library.ts';
import { musicOf, musicOn, musicVolume, QUIETEST_DB, USUAL_DB } from './music.ts';

const PLACES: Record<Scene, { title: string; none: string }> = {
  menu: { title: 'Start screen', none: 'No track. Its name has to start with “Menu”.' },
  workspace: { title: 'Workspace', none: 'No tracks. Their names have to start with “Workspace”.' },
  campaign: {
    title: 'Campaign',
    none: 'No track of its own, so the music goes on. Its name has to start with “Campaign”.',
  },
};

/** Whether there is music, how loud, and which files it comes from. */
export function MusicSection() {
  const bench = useBench();
  const { player, library, refresh } = musicOf(bench);
  const [on, setOn] = useSetting(bench.settings, musicOn);
  const [volume, setVolume] = useSetting(bench.settings, musicVolume);
  const { tracks, unused } = useObservable(library);
  const playing = useObservable(player.playing);
  const damaged = useObservable(player.damaged);
  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <div className="audio-settings">
      <div className="settings-row">
        <div>
          <span>Music</span>
          <p>Fades away while a circuit uses your speakers or microphone, and returns after.</p>
        </div>
        <Switch label="Music" checked={on} onChange={setOn} />
      </div>
      {on && (
        <>
          <Fader
            label="Music level"
            value={volume}
            min={QUIETEST_DB}
            max={0}
            home={USUAL_DB}
            onChange={setVolume}
          />
          <Now />
          <dl className="audio-tracks">
            {SCENES.map((scene) => (
              <div key={scene}>
                <dt>{PLACES[scene].title}</dt>
                {tracks[scene].map(({ url, title }) => (
                  <dd key={url} aria-current={url === playing?.url || undefined}>
                    {title}
                    {damaged.includes(title) && ' (this file cannot be played)'}
                  </dd>
                ))}
                {tracks[scene].length === 0 && <dd className="audio-note">{PLACES[scene].none}</dd>}
              </div>
            ))}
          </dl>
          {unused.length > 0 && (
            <p className="audio-note" data-tone="caution">
              Not played, because the name does not say where: {unused.join(', ')}
            </p>
          )}
          <div className="audio-row">
            <Button onClick={() => player.next()} disabled={!playing}>
              Next track
            </Button>
            <Button onClick={bench.music.reveal}>Open music folder</Button>
          </div>
        </>
      )}
    </div>
  );
}

function Now() {
  const bench = useBench();
  const { player, makesRoom } = musicOf(bench);
  const playing = useObservable(player.playing);
  const room = useObservable(makesRoom);
  const { muted } = useObservable(bench.audio.settings);
  const text = muted
    ? 'Silent now, because the sound of LiveBench is off.'
    : room
      ? 'Waiting while your circuit uses sound.'
      : playing
        ? `Playing ${playing.title}`
        : 'Nothing is playing.';
  return <p className="audio-note">{text}</p>;
}
