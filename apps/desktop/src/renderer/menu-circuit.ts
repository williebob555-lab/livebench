import { DocumentStore } from '@livebench/document';
import { type Showpiece, showpieces } from '@livebench/examples';
import type { CoreClient, LiveCircuit, SettingsStore } from '@livebench/module';
import { Observable, type Readable } from '@livebench/ui';
import { menuCircuitSetting } from './settings.ts';

/** Any circuit but the one of last time. */
export function pickShowpiece(last: string, random: () => number = Math.random): Showpiece {
  const others = showpieces.filter(({ id }) => id !== last);
  return others[Math.floor(random() * others.length)] as Showpiece;
}

/** The circuit that runs beside the main menu. Another one is picked each time the app starts. */
export class MenuCircuit {
  readonly piece: Showpiece;
  /** Its switches stay as they were left until the app is closed. */
  readonly store: DocumentStore;
  /** Set while the start screen is in view. */
  readonly shown = new Observable(false);

  constructor(settings: SettingsStore) {
    this.piece = pickShowpiece(settings.get(menuCircuitSetting));
    settings.set(menuCircuitSetting, this.piece.id);
    this.store = new DocumentStore(this.piece.create());
  }

  /** Lets its time run whenever the core has it and the window can be seen. */
  start(core: CoreClient, live: Readable<LiveCircuit | null>): void {
    let isRunning = false;
    const follow = () => {
      const isLoaded = live.get() !== null;
      const wanted = isLoaded && document.visibilityState === 'visible';
      if (wanted === isRunning) return;
      isRunning = wanted;
      // Whatever takes its place in the core begins with time standing still.
      if (!isLoaded) return;
      const request = wanted
        ? core.request('transport.play', { direction: 'forward', speed: 1 })
        : core.request('transport.pause', {});
      request.catch((error) => console.error('The circuit of the menu did not follow', error));
    };
    live.subscribe(follow);
    document.addEventListener('visibilitychange', follow);
    follow();
  }
}
