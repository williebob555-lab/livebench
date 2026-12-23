import { Observable } from '@livebench/ui';

/** Run, Stop, Single and Force Trig are not part of the circuit: they refer to one moment of one run. */
export interface RunState {
  stoppedAt: number | null;
  /** Simulated time at which Single was pressed. */
  armedAt: number | null;
  /** Simulated time at which Force Trig was pressed. */
  forcedAt: number | null;
  /** Simulated time from which sweeps count in the Pass/Fail test. */
  testedFrom: number;
}

/** Run state survives leaving the bench, but not the app. */
const runStates = new Map<string, Observable<RunState>>();
export const RUNNING: RunState = { stoppedAt: null, armedAt: null, forcedAt: null, testedFrom: 0 };

export function runState(partId: string): Observable<RunState> {
  let state = runStates.get(partId);
  if (!state) {
    state = new Observable(RUNNING);
    runStates.set(partId, state);
  }
  return state;
}
