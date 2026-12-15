import { createHash } from 'node:crypto';
import { MODEL } from './gemini.ts';
import { GeminiLimits, httpStatus } from './geminiLimits.ts';

export type Stage = 'behavioral' | 'technical' | 'seniority' | 'summary';
const MAX_ENTRIES = 128;
const RETENTION_MS = 24 * 60 * 60_000;

interface Entry {
  pending: Promise<unknown>;
  controller: AbortController;
  consumers: number;
  timer?: NodeJS.Timeout;
}

// Only the input hash and validated result survive the request.
export class ReportCache {
  private entries = new Map<string, Entry>();
  constructor(private limits = new GeminiLimits()) {}

  async get(
    stage: Stage,
    input: unknown,
    run: (signal: AbortSignal) => Promise<unknown>,
    session?: AbortSignal,
  ) {
    session?.throwIfAborted();
    const key = createHash('sha256').update(stage).update(JSON.stringify(input)).digest('hex');
    let entry = this.entries.get(key);
    if (!entry) {
      this.limits.check(MODEL);
      if (this.entries.size >= MAX_ENTRIES) {
        const oldest = this.entries.keys().next().value!;
        clearTimeout(this.entries.get(oldest)?.timer);
        this.entries.delete(oldest);
      }
      const controller = new AbortController();
      entry = {
        controller,
        consumers: 0,
        pending: this.measure(stage, () => run(controller.signal)),
      };
      this.entries.set(key, entry);
      const remove = () => {
        if (this.entries.get(key) === entry) this.entries.delete(key);
      };
      entry.pending.then(() => {
        if (entry && this.entries.get(key) === entry)
          entry.timer = setTimeout(remove, RETENTION_MS).unref();
      }, remove);
    }
    // A disconnected tab must not cancel another tab's retry of the same score.
    entry.consumers++;
    const cancel = () => {
      if (--entry.consumers === 0 && !entry.timer) {
        if (this.entries.get(key) === entry) this.entries.delete(key);
        entry.controller.abort();
      }
    };
    session?.addEventListener('abort', cancel, { once: true });
    try {
      return await entry.pending;
    } finally {
      session?.removeEventListener('abort', cancel);
      if (!session?.aborted) entry.consumers--;
    }
  }

  private async measure(stage: Stage, run: () => Promise<unknown>) {
    const started = performance.now();
    let outcome = 'success';
    let status: number | undefined;
    try {
      const result = await run();
      status = 200;
      return result;
    } catch (error) {
      status = httpStatus(error);
      const limit = this.limits.record(MODEL, error);
      if (limit) {
        outcome = limit.daily ? 'daily-limit' : 'limit';
        throw limit;
      }
      if (error instanceof Error && error.name === 'AbortError') outcome = 'cancelled';
      else outcome = error instanceof Error && /timeout/i.test(error.name) ? 'timeout' : 'error';
      throw error;
    } finally {
      console.info('[gemini]', {
        stage,
        model: MODEL,
        calls: 1,
        status,
        outcome,
        elapsedMs: Math.round(performance.now() - started),
      });
    }
  }
}
