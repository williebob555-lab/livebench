import { type BenchContext, booleanSetting, type Setting } from '@livebench/module';
import type { AudioStatus } from '@livebench/protocol';
import { Observable } from '@livebench/ui';
import { type Library, type Scene, sortTracks } from './library.ts';
import { FADES, MusicPlayer } from './player.ts';

export const musicOn = booleanSetting('music.on', true);

export const QUIETEST_DB = -40;
export const USUAL_DB = -14;
export const musicVolume: Setting<number> = {
  key: 'music.volumeDb',
  default: USUAL_DB,
  accepts: (value): value is number =>
    typeof value === 'number' && value >= QUIETEST_DB && value <= 0,
};

/** Milliseconds of quiet after a circuit, so that pausing it for a moment does not start music. */
const QUIET_AFTER_CIRCUIT = 4000;

export interface Music {
  player: MusicPlayer;
  library: Observable<Library>;
  /** The circuit is making or taking in sound, or has done so just now. */
  makesRoom: Observable<boolean>;
  /** Looks for new files. */
  refresh(): Promise<void>;
}

const running = new WeakMap<BenchContext, Music>();

export function musicOf(bench: BenchContext): Music {
  let music = running.get(bench);
  if (!music) {
    const library = new Observable(sortTracks([]));
    let known = '';
    music = {
      player: new MusicPlayer(bench.audio),
      library,
      makesRoom: new Observable(false),
      refresh: async () => {
        const files = await bench.music.list();
        const found = JSON.stringify(files);
        if (found === known) return;
        known = found;
        library.set(sortTracks(files));
      },
    };
    running.set(bench, music);
  }
  return music;
}

/**
 * Whether the core makes or takes in sound. It keeps the speakers open for a circuit that is
 * paused. Without a circuit that has speakers, it only opens them for the test sound.
 */
export const usesSound = (
  status: AudioStatus | null,
  circuit: { hasSpeaker: boolean; timeRuns: boolean },
): boolean =>
  status?.input.state === 'running' ||
  (status?.output.state === 'running' && (circuit.timeRuns || !circuit.hasSpeaker));

/** Where the user is, as far as there is music for it. */
export function sceneFor(
  place: { circuit: boolean; screen: boolean },
  { tracks }: Library,
): Scene | null {
  const around: Scene = place.circuit ? 'workspace' : 'menu';
  const scene = place.screen && tracks.campaign.length > 0 ? 'campaign' : around;
  return tracks[scene].length > 0 ? scene : null;
}

export function startMusic(bench: BenchContext): () => void {
  const { player, library, makesRoom, refresh } = musicOf(bench);
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let wasMakingRoom = false;

  const update = () => {
    const allowed = bench.settings.get(musicOn) && !bench.audio.settings.get().muted;
    const room = makesRoom.get();
    const place = { circuit: bench.circuit.get() !== null, screen: bench.screen.get() !== null };
    const scene = allowed && !room ? sceneFor(place, library.get()) : null;
    const returns = wasMakingRoom && !room;
    wasMakingRoom = room;
    player.show(scene, {
      out: scene ? FADES.scene : FADES.away,
      in: returns ? FADES.back : FADES.scene,
    });
  };
  const listen = () => {
    const status = bench.audio.status.get();
    const parts = Object.values(bench.circuit.get()?.get().parts ?? {});
    const hasSpeaker = parts.some(({ type }) => type === 'audio-output' || type === 'loudspeaker');
    const timeRuns = bench.core.frame.get()?.playing ?? false;
    if (usesSound(status, { hasSpeaker, timeRuns })) {
      clearTimeout(quiet);
      quiet = undefined;
      makesRoom.set(true);
    } else if (makesRoom.get() && quiet === undefined) {
      quiet = setTimeout(() => {
        quiet = undefined;
        makesRoom.set(false);
      }, QUIET_AFTER_CIRCUIT);
    }
  };
  const setLevel = () => player.setLevel(bench.settings.get(musicVolume));
  // Files are added outside of the app, so there can only be new ones when the user returns.
  window.addEventListener('focus', refresh);

  const stops = [
    makesRoom.subscribe(update),
    bench.circuit.subscribe(update),
    bench.screen.subscribe(update),
    bench.audio.settings.subscribe(update),
    bench.settings.watch(musicOn).subscribe(update),
    bench.settings.watch(musicVolume).subscribe(setLevel),
    library.subscribe(() => {
      player.setLibrary(library.get());
      update();
    }),
    bench.audio.status.subscribe(listen),
    bench.core.frame.subscribe(listen),
    () => window.removeEventListener('focus', refresh),
    () => clearTimeout(quiet),
    () => player.show(null, { out: 0.01, in: 0 }),
  ];
  setLevel();
  refresh();
  return () => {
    for (const stop of stops) stop();
  };
}
