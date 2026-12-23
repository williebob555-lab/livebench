/**
 * Text files in the LiveBench folder that several devices share by syncing it. Each device writes
 * only its own file of a kind and reads everyone's, so syncing can never cause a conflict.
 */
export interface DeviceLogs {
  /**
   * This device's file and everyone else's, in no particular order. Null while the LiveBench folder
   * cannot be found.
   */
  read(kind: string): Promise<{ own: string | null; others: string[] } | null>;
  /** Replaces this device's file. */
  write(kind: string, text: string): Promise<void>;
  /** Called when another device's file has arrived or another folder was chosen, lost or found. */
  onChange(listener: () => void): () => void;
}
