/** Fake time for runtime tests: nothing fires until `advance(ms)`. */
import type { Timers } from "../timers";

interface Job {
  id: number;
  at: number;
  every: number | null;
  fn: () => void;
}

export class ManualTimers implements Timers {
  private time = 0;
  private nextId = 1;
  private jobs: Job[] = [];

  now(): number {
    return this.time;
  }
  setTimeout(fn: () => void, ms: number): unknown {
    return this.add(fn, ms, null);
  }
  setInterval(fn: () => void, ms: number): unknown {
    return this.add(fn, ms, ms);
  }
  clearTimeout(handle: unknown): void {
    this.jobs = this.jobs.filter((j) => j.id !== handle);
  }
  clearInterval(handle: unknown): void {
    this.clearTimeout(handle);
  }
  /** Pending timers (for tests that check cleanup). */
  get count(): number {
    return this.jobs.length;
  }

  /** Move the clock forward, firing due timers in order. */
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const due = this.jobs
        .filter((j) => j.at <= end)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      this.time = due.at;
      if (due.every === null) this.jobs = this.jobs.filter((j) => j !== due);
      else due.at += due.every;
      due.fn();
    }
    this.time = end;
  }

  private add(fn: () => void, ms: number, every: number | null): number {
    const id = this.nextId++;
    this.jobs.push({ id, at: this.time + Math.max(0, ms), every, fn });
    return id;
  }
}

/** Let every queued message and microtask run (loopback delivery is async). */
export async function settle(rounds = 3): Promise<void> {
  for (let i = 0; i < rounds; i++) await new Promise((r) => setTimeout(r, 0));
}
