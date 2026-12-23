import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { catalog } from '@livebench/catalog';
import { parseDocument, serializeDocument } from '@livebench/document';

/**
 * Circuits can use files, such as recordings. A path like C:\Users\… means nothing on another
 * device, so files that travel with the circuit are stored relative to it.
 */
export function toStored(text: string, circuitPath: string, sharedFolder: string | null): string {
  const home = dirname(circuitPath);
  const inside = (path: string, folder: string) => path.startsWith(folder + sep);
  return mapFiles(text, (path) => {
    const travels =
      inside(path, home) ||
      (sharedFolder && inside(path, sharedFolder) && inside(circuitPath, sharedFolder));
    return travels ? relative(home, path).replaceAll('\\', '/') : path;
  });
}

export function fromStored(text: string, circuitPath: string): string {
  // A path from another system is absolute too, even if this one does not recognise it.
  const isForeign = (path: string) => /^([a-z]:)?[\\/]/i.test(path);
  return mapFiles(text, (path) =>
    isAbsolute(path) || isForeign(path) ? path : resolve(dirname(circuitPath), path),
  );
}

/** Points at the files of a folder that has moved, for a circuit that knows them by full paths. */
export const withMovedFiles = (text: string, from: string, to: string): string =>
  mapFiles(text, (path) => afterMove(path, from, to));

/** Where a file is now that the folder `from` is at `to`. */
export function afterMove(path: string, from: string, to: string): string {
  return path.startsWith(from + sep) ? to + path.slice(from.length) : path;
}

function mapFiles(text: string, change: (path: string) => string): string {
  let document: ReturnType<typeof parseDocument>;
  try {
    document = parseDocument(text);
  } catch {
    // The window explains what is wrong with the file.
    return text;
  }
  let changed = false;
  for (const part of Object.values(document.parts)) {
    for (const { kind, id } of catalog.get(part.type)?.params ?? []) {
      const path = part.params[id];
      if (kind !== 'file' || typeof path !== 'string' || path === '') continue;
      part.params[id] = change(path);
      changed ||= part.params[id] !== path;
    }
  }
  return changed ? serializeDocument(document) : text;
}
