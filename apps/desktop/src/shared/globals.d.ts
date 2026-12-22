import type { DesktopApi } from './api.ts';

declare global {
  /** Set from package.json at build time. */
  const __APP_VERSION__: string;

  interface Window {
    desktop: DesktopApi;
  }
}
