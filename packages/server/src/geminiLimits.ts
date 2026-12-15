import { z } from 'zod';

export class GeminiLimitError extends Error {
  constructor(
    readonly seconds: number,
    readonly daily: boolean,
  ) {
    super(
      daily
        ? 'Gemini reached its daily limit. Keep this page open. You can retry after midnight Pacific time.'
        : 'Gemini reached its request limit. Keep this page open and retry when the limit resets.',
    );
  }
}

// Gemini resets daily request quotas at midnight Pacific, including on clock-change days.
function nextReset(now: number) {
  const hour = 3_600_000;
  const pacific = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  let reset = now - (now % hour) + hour;
  while (pacific.format(reset) !== '00') reset += hour;
  return reset;
}

const providerError = z.object({
  error: z.object({
    error: z.object({
      details: z.array(
        z.object({
          retryDelay: z.string().optional(),
          violations: z.array(z.object({ quotaId: z.string().optional() })).optional(),
        }),
      ),
    }),
  }),
});

export function httpStatus(error: unknown) {
  return error instanceof Error && 'status' in error && typeof error.status === 'number'
    ? error.status
    : undefined;
}

export class GeminiLimits {
  private pauses = new Map<string, { until: number; daily: boolean }>();

  check(model: string) {
    const pause = this.pauses.get(model);
    if (!pause) return;
    const remaining = pause.until - Date.now();
    if (remaining > 0) throw new GeminiLimitError(Math.ceil(remaining / 1000), pause.daily);
    this.pauses.delete(model);
  }

  record(model: string, error: unknown) {
    if (!(error instanceof Error) || httpStatus(error) !== 429) return;
    const now = Date.now();
    const details = providerError.safeParse(error).data?.error.error.details ?? [];
    const daily =
      details.some((d) => d.violations?.some((v) => /perday/i.test(v.quotaId ?? ''))) ||
      /requests?\s*per\s*day|daily quota/i.test(error.message);
    const headers = 'headers' in error ? error.headers : null;
    const retry = headers instanceof Headers ? headers.get('retry-after') : null;
    const seconds =
      retry && !/^\d+$/.test(retry) ? (Date.parse(retry) - now) / 1000 : Number(retry);
    const delay = parseFloat(details.find((d) => d.retryDelay)?.retryDelay ?? '');
    const until = daily
      ? nextReset(now)
      : now + 1000 * (seconds > 0 ? seconds : delay > 0 ? delay : 60);
    const previous = this.pauses.get(model);
    if (!previous || previous.until < until) this.pauses.set(model, { until, daily });
    const pause = this.pauses.get(model)!;
    return new GeminiLimitError(Math.ceil((pause.until - now) / 1000), pause.daily);
  }
}

export const geminiLimits = new GeminiLimits();
