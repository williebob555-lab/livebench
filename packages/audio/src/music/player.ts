import type { AudioLink } from '@livebench/module';
import { Observable } from '@livebench/ui';
import { OutputDevice } from '../output-device.ts';
import { Deck } from './deck.ts';
import { type Library, type Scene, Shuffle, type Track } from './library.ts';

/** Seconds of the changes. */
export const FADES = {
  /** From one place to another. */
  scene: 2.5,
  /** The end of a track, under the start of the next. */
  end: 4,
  start: 1,
  /** Making room for a circuit. */
  away: 0.8,
  back: 4,
} as const;

/** Plays the music of a scene, and crosses over to another. Knows nothing about circuits. */
export class MusicPlayer {
  readonly playing = new Observable<Track | null>(null);
  /** Titles of files that cannot be played. */
  readonly damaged = new Observable<readonly string[]>([]);

  readonly #output: OutputDevice;
  #library: Library | null = null;
  #scene: Scene | null = null;
  #deck: Deck | null = null;
  /** Tracks that are fading out. */
  #leaving = 0;
  #volume: GainNode | null = null;
  #level = 1;
  /** Where each scene goes on when the user returns to it. */
  readonly #resting = new Map<Scene, { track: Track; position: number }>();
  readonly #shuffles: Record<Scene, Shuffle> = {
    menu: new Shuffle(),
    workspace: new Shuffle(),
    campaign: new Shuffle(),
  };
  /** Counts changes, so that one that had to wait knows whether it is still wanted. */
  #change = 0;

  constructor(audio: AudioLink) {
    this.#output = new OutputDevice(audio, 'playback');
    audio.settings.subscribe(() => this.#output.follow());
  }

  setLibrary(library: Library): void {
    this.#library = library;
    const known = new Set(Object.values(library.tracks).flatMap((all) => all.map((t) => t.url)));
    for (const [scene, { track }] of this.#resting) {
      if (!known.has(track.url)) this.#resting.delete(scene);
    }
    this.damaged.set([]);
    if (!this.#scene) return;
    const current = this.#deck?.track.url;
    if (!current || !known.has(current)) this.#start(this.#scene, FADES.scene, FADES.scene);
  }

  setLevel(db: number): void {
    this.#level = 10 ** (db / 20);
    const { currentTime = 0 } = this.#volume?.context ?? {};
    this.#volume?.gain.setTargetAtTime(this.#level, currentTime, 0.05);
  }

  /** Goes to the music of a scene, or to silence with null. */
  show(scene: Scene | null, fades: { out: number; in: number }): void {
    if (scene === this.#scene) return;
    this.#rest();
    this.#scene = scene;
    if (scene) this.#start(scene, fades.out, fades.in);
    else this.#leave(fades.out);
  }

  /** Goes to another track of the same scene. */
  next(fadeOut: number = FADES.start, fadeIn: number = FADES.start): void {
    const scene = this.#scene;
    if (!scene) return;
    this.#resting.delete(scene);
    this.#start(scene, fadeOut, fadeIn);
  }

  #rest(): void {
    if (!this.#scene || !this.#deck) return;
    const { track, position } = this.#deck;
    this.#resting.set(this.#scene, { track, position });
  }

  #leave(fade: number): void {
    this.#change += 1;
    const deck = this.#deck;
    this.#deck = null;
    this.playing.set(null);
    if (!deck) return;
    this.#leaving += 1;
    deck.close(fade, () => {
      this.#leaving -= 1;
      if (this.#leaving === 0 && !this.#scene) this.#output.close();
    });
  }

  async #start(scene: Scene, fadeOut: number, fadeIn: number): Promise<void> {
    this.#leave(fadeOut);
    const change = this.#change;
    const playable = (this.#library?.tracks[scene] ?? []).filter(
      ({ title }) => !this.damaged.get().includes(title),
    );
    const resting = this.#resting.get(scene);
    this.#resting.delete(scene);
    const track = resting?.track ?? this.#shuffles[scene].next(playable);
    if (!track) return;
    const context = await this.#output.open();
    if (change !== this.#change) return;
    if (!this.#volume) {
      this.#volume = new GainNode(context, { gain: this.#level });
      this.#volume.connect(context.destination);
    }
    const deck = new Deck(context, this.#volume, track, resting?.position ?? 0, {
      overlap: FADES.end,
      onEnd: () => this.#deck === deck && this.next(FADES.end, FADES.start),
      onError: () => {
        if (this.#deck !== deck) return;
        this.damaged.set([...this.damaged.get(), track.title]);
        this.next();
      },
    });
    this.#deck = deck;
    this.playing.set(track);
    deck.play(fadeIn);
  }
}
