import { useBench } from '@livebench/module';
import { useCallback } from 'react';

/**
 * Where a recording is at a moment of simulated time, in seconds from its start. It follows time
 * like tape: it stands still, slows down and runs backwards along with the circuit.
 */
export function playheadAt(time: number, began: number, length: number, repeat: boolean): number {
  const played = Math.max(0, time - began);
  return repeat && length > 0 ? played % length : Math.min(played, length);
}

/** Returns a function to call while drawing. It keeps its identity as long as the arguments do. */
export function usePlayhead(partId: string, length: number, repeat: boolean): () => number {
  const { core, status } = useBench();
  return useCallback(() => {
    const recording = status.get()?.recordings.find(({ device }) => device === partId);
    const frame = core.frame.get();
    return recording && frame ? playheadAt(frame.time, recording.began, length, repeat) : 0;
  }, [core, status, partId, length, repeat]);
}
