import { createReadStream } from 'node:fs';
import { mkdir, readdir, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { Readable } from 'node:stream';
import type { MusicFile } from '@livebench/module';

export const MUSIC_SCHEME = 'livebench-music';
export const MUSIC = 'Music';

/** What Chromium plays on every system. */
const TYPES: Record<string, string> = {
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
};

const typeOf = (name: string) => TYPES[extname(name).toLowerCase()];
const stem = (name: string) => name.slice(0, -extname(name).length).toLowerCase();

/** The recordings that came with the app, and those in the LiveBench folder. */
export class MusicLibrary {
  readonly #bundled: string;
  readonly #root: () => string;

  constructor(bundled: string, root: () => string) {
    this.#bundled = bundled;
    this.#root = root;
  }

  get folder(): string {
    return join(this.#root(), MUSIC);
  }

  async list(): Promise<MusicFile[]> {
    const own = await this.#find(this.folder, true);
    const bundled = await this.#find(this.#bundled, false);
    // The user's version of a track replaces the one that came with the app.
    const replaced = new Set(own.map(({ name }) => stem(name)));
    return [...own, ...bundled.filter(({ name }) => !replaced.has(stem(name)))];
  }

  async prepare(): Promise<string> {
    await mkdir(this.folder, { recursive: true });
    return this.folder;
  }

  /** Answers for the addresses in `list`, and for nothing else on this computer. */
  readonly serve = async (request: Request): Promise<Response> => {
    const { hostname, pathname } = new URL(request.url);
    const name = decodeURIComponent(pathname.slice(1));
    const type = typeOf(name);
    if (!type || /[\\/]/.test(name)) return new Response(null, { status: 404 });
    const path = join(hostname === 'own' ? this.folder : this.#bundled, name);
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) return new Response(null, { status: 404 });

    const range = parseRange(request.headers.get('range'), info.size);
    if (range === 'invalid') {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${info.size}` },
      });
    }
    const { start, end } = range ?? { start: 0, end: info.size - 1 };
    const headers: Record<string, string> = {
      'Content-Type': type,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
      // Without this, the window may play the sound but not change its volume.
      'Access-Control-Allow-Origin': '*',
    };
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
    const body = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
    return new Response(body, { status: range ? 206 : 200, headers });
  };

  async #find(folder: string, own: boolean): Promise<MusicFile[]> {
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
    const names = entries
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && typeOf(entry.name))
      .map(({ name }) => name)
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    const found = await Promise.all(
      names.map(async (name): Promise<MusicFile[]> => {
        const info = await stat(join(folder, name)).catch(() => null);
        // A sync service creates the file before it has any content.
        if (!info?.size) return [];
        const version = `${Math.round(info.mtimeMs)}-${info.size}`;
        const url = `${MUSIC_SCHEME}://${own ? 'own' : 'app'}/${encodeURIComponent(name)}?${version}`;
        return [{ name, url, own }];
      }),
    );
    return found.flat();
  }
}

/** Only the form that browsers use for sound: 'bytes=start-' or 'bytes=start-end'. */
export function parseRange(
  header: string | null,
  size: number,
): { start: number; end: number } | 'invalid' | null {
  const match = header?.match(/^bytes=(\d+)-(\d*)$/);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Math.min(size - 1, match[2] ? Number(match[2]) : size - 1);
  return start > end ? 'invalid' : { start, end };
}
