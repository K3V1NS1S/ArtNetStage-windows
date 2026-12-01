// Orologio della testina: valore corrente + iscritti. Sta fuori da React così la riproduzione (60 Hz) aggiorna solo
// la testina e l'etichetta del tempo, mai l'intera scheda.
import { useSyncExternalStore } from 'react';

export class Clock {
  private t = 0;
  private listeners = new Set<() => void>();

  get time(): number {
    return this.t;
  }

  set(t: number): void {
    if (t === this.t) return;
    this.t = t;
    this.listeners.forEach((l) => l());
  }

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  snapshot = (): number => this.t;
}

export function useClockTime(clock: Clock): number {
  return useSyncExternalStore(clock.subscribe, clock.snapshot, clock.snapshot);
}
