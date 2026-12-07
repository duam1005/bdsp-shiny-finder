/**
 * Countdown beeps for the two A presses, kept outside React so they keep playing while the user
 * switches between steps. Must be armed from a tap (iOS audio unlock).
 */
import { useSyncExternalStore } from 'react';
import { scheduleCountdown, unlockAudio, audioReady } from './audio';
import { epochToPerf } from './time';

let cancels: (() => void)[] = [];
let armedKey: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Schedule 3·2·1 + long beep for each epoch time. `key` identifies the plan (its createdAt). */
export function armAlarms(key: number, times: number[]): boolean {
  unlockAudio();
  cancels.forEach((c) => c());
  cancels = times.map((t) => scheduleCountdown(epochToPerf(t)));
  armedKey = key;
  emit();
  return audioReady();
}

export function cancelAlarms(): void {
  cancels.forEach((c) => c());
  cancels = [];
  armedKey = null;
  emit();
}

export function useArmedKey(): number | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => armedKey,
  );
}
