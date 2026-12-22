import type { DocumentStore } from '@livebench/document';
import type { Readable } from '@livebench/ui';
import { createContext, useContext } from 'react';
import type { CoreClient } from './core-client.ts';
import type { SettingsStore } from './settings.ts';

export interface Notice {
  tone: 'info' | 'problem';
  title: string;
  detail?: string;
  action?: { label: string; run(): void };
}

/** What the shell offers to every feature. */
export interface BenchContext {
  /** The open circuit, or null on the start screen. Watch it: opening a file replaces it. */
  circuit: Readable<DocumentStore | null>;
  core: CoreClient;
  settings: SettingsStore;
  /** The theme in effect, after resolving 'follow the system'. */
  theme: Readable<'dark' | 'light'>;
  runCommand(id: string): void;
  /** Opens a panel, or brings it to the front. */
  showPanel(id: string): void;
  notify(notice: Notice): void;
}

const Context = createContext<BenchContext | null>(null);

export const BenchProvider = Context.Provider;

export function useBench(): BenchContext {
  const context = useContext(Context);
  if (!context) throw new Error('useBench needs a BenchProvider above it');
  return context;
}
