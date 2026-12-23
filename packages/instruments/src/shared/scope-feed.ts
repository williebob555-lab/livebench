import type { CoreClient } from '@livebench/module';
import type { Frame, ScopeRequest, ScopeScreen } from '@livebench/protocol';

/**
 * Shares the core's list of scope screens between all open instruments. Each asks for a screen
 * under its own key and reads it back from every frame.
 */
export class ScopeFeed {
  static readonly #feeds = new WeakMap<CoreClient, ScopeFeed>();
  readonly #core: CoreClient;
  readonly #requests = new Map<string, ScopeRequest>();
  /** Keys in the order in which the newest frames hold their screens. */
  #order: string[] = [];
  #scheduled = false;

  static of(core: CoreClient): ScopeFeed {
    let feed = ScopeFeed.#feeds.get(core);
    if (!feed) {
      feed = new ScopeFeed(core);
      ScopeFeed.#feeds.set(core, feed);
    }
    return feed;
  }

  private constructor(core: CoreClient) {
    this.#core = core;
    // A restarted core knows nothing of earlier requests.
    core.status.subscribe(() => {
      this.#order = [];
      if (core.status.get() === 'ready') this.#schedule();
    });
  }

  /** Asks for a screen in every frame, or stops asking. */
  set(key: string, request: ScopeRequest | null): void {
    if (request) this.#requests.set(key, request);
    else if (!this.#requests.delete(key)) return;
    this.#schedule();
  }

  /** The screen in a frame, or null until the core has answered. */
  screen(key: string, frame: Frame | null): ScopeScreen | null {
    const index = this.#order.indexOf(key);
    return (index >= 0 && frame?.scopes[index]) || null;
  }

  /** Asks for one screen, or gives null if the simulation does not answer. */
  async once(key: string, request: ScopeRequest): Promise<ScopeScreen | null> {
    this.set(key, request);
    const { frame } = this.#core;
    const answer = await new Promise<ScopeScreen | null>((resolve) => {
      const finish = (screen: ScopeScreen | null) => {
        clearTimeout(timer);
        unsubscribe();
        resolve(screen);
      };
      const timer = setTimeout(() => finish(null), 1000);
      const unsubscribe = frame.subscribe(() => {
        const screen = this.screen(key, frame.get());
        if (screen) finish(screen);
      });
    });
    this.set(key, null);
    return answer;
  }

  /** A knob turn changes several instruments' requests at once, so they are sent together. */
  #schedule(): void {
    if (this.#scheduled) return;
    this.#scheduled = true;
    queueMicrotask(() => {
      this.#scheduled = false;
      if (this.#core.status.get() !== 'ready') return;
      const entries = [...this.#requests];
      this.#core.request('scopes.set', { scopes: entries.map(([, request]) => request) }).then(
        () => {
          // The core answers in order, so every later frame matches this list.
          this.#order = entries.map(([key]) => key);
        },
        (error: unknown) => console.error('The core refused the scope settings', error),
      );
    });
  }
}
