import type { MusicFile } from '@livebench/module';

/** Where the user is. Each place can have its own music. */
export const SCENES = ['menu', 'workspace', 'campaign'] as const;
export type Scene = (typeof SCENES)[number];

export interface Track {
  title: string;
  url: string;
  own: boolean;
}

export interface Library {
  tracks: Record<Scene, Track[]>;
  /** Names that do not say where to play them. */
  unused: string[];
}

const NAMES: [Scene, RegExp][] = [
  ['menu', /^(main )?menu/i],
  ['workspace', /^workspace/i],
  ['campaign', /^campaign/i],
];

export function sortTracks(files: MusicFile[]): Library {
  const library: Library = { tracks: { menu: [], workspace: [], campaign: [] }, unused: [] };
  for (const { name, url, own } of files) {
    const scene = NAMES.find(([, pattern]) => pattern.test(name))?.[0];
    if (scene) library.tracks[scene].push({ title: name.replace(/\.[^.]+$/, ''), url, own });
    else library.unused.push(name);
  }
  return library;
}

/** Any track but the last one, and none again before all others have been played. */
export class Shuffle {
  readonly #random: () => number;
  /** Addresses, oldest first. */
  #played: string[] = [];

  constructor(random: () => number = Math.random) {
    this.#random = random;
  }

  next(tracks: readonly Track[]): Track | null {
    let fresh = tracks.filter(({ url }) => !this.#played.includes(url));
    if (fresh.length === 0) {
      const last = this.#played.at(-1);
      this.#played = [];
      fresh = tracks.length > 1 ? tracks.filter(({ url }) => url !== last) : [...tracks];
    }
    const track = fresh[Math.floor(this.#random() * fresh.length)] ?? null;
    if (track) this.#played.push(track.url);
    return track;
  }
}
