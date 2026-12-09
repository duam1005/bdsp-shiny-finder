/**
 * Countdown beeps for the two A presses, kept outside React so they keep playing while the user
 * switches between steps. Must be armed from a tap (iOS audio unlock).
 *
 * Invariants (tested in tests/recovery.test.ts):
 *  - at most one set of alarms exists: arming again cancels every earlier beep first
 *  - alarms belong to one plan (key = plan.createdAt); `syncAlarms` cancels them as soon as that plan is gone,
 *    stopped or replaced, so a reset can never leave an old beep that still rings
 */
import { useSyncExternalStore } from 'react';
import { scheduleCountdown, unlockAudio, audioReady } from './audio';
import { epochToPerf } from './time';

export type Scheduler = (atPerfMs: number) => () => void;

export class AlarmManager {
  private cancels: (() => void)[] = [];
  key: number | null = null;
  /** perf-time of each armed press (for diagnostics/tests) */
  times: number[] = [];
  private listeners = new Set<() => void>();

  constructor(private schedule: Scheduler) {}

  arm(key: number, perfTimes: number[]): void {
    this.cancelAll(false);
    this.cancels = perfTimes.map((t) => this.schedule(t));
    this.times = perfTimes.slice();
    this.key = key;
    this.emit();
  }

  cancel(): void {
    this.cancelAll(true);
  }

  /** Keep alarms only if they belong to the live, running plan. */
  sync(planKey: number | null, stopped: boolean): void {
    if (this.key !== null && (planKey === null || planKey !== this.key || stopped)) this.cancel();
  }

  get active(): number {
    return this.cancels.length;
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private cancelAll(emit: boolean) {
    this.cancels.forEach((c) => c());
    this.cancels = [];
    this.times = [];
    const had = this.key !== null;
    this.key = null;
    if (emit && had) this.emit();
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }
}

const manager = new AlarmManager(scheduleCountdown);

/** Schedule 3·2·1 + long beep for each epoch time. `key` identifies the plan (its createdAt). */
export function armAlarms(key: number, times: number[]): boolean {
  unlockAudio();
  manager.arm(key, times.map(epochToPerf));
  return audioReady();
}

export function cancelAlarms(): void {
  manager.cancel();
}

export function syncAlarms(planKey: number | null, stopped: boolean): void {
  manager.sync(planKey, stopped);
}

export function useArmedKey(): number | null {
  return useSyncExternalStore(manager.subscribe, () => manager.key);
}
