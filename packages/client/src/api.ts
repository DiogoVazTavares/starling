import { fallbackFollowUp, pickFollowUp } from '@starling/bank';
import type { SessionAnswer } from './sessionProgress.ts';

/**
 * The feedback contract, mirrored from wayfinder/tickets/002-feedback-rubric.md — the same
 * shape the server pins as Gemini's `response_format` schema.
 */

export interface Dimension {
  name: string;
  score: number;
  note: string;
}

export interface Feedback {
  dimensions: Dimension[];
  fixIts: string[];
  overallSummary: string;
  /** Advisory only — it never gates. The user decides when an answer is good enough. */
  interviewReady: boolean;
}

export interface PickerHistoryEntry {
  questionId: string;
  questionText: string;
  coverageNote?: string;
}

export interface PickFollowUpCandidate {
  id: string;
  text: string;
  tags?: string[];
  required?: boolean;
}

export interface PickFollowUpRequest {
  treeId: string;
  answeredQuestionId: string;
  answeredQuestionText: string;
  audioBase64: string;
  candidates: PickFollowUpCandidate[];
  history: PickerHistoryEntry[];
  followUpsAsked: number;
}

export type PickFollowUpResponse = { next: 'done' } | { next: string; reason?: string };

export class ReportLimitError extends Error {
  readonly retryAfter: number;

  constructor(message: string, retryAfter: number) {
    super(message);
    this.retryAfter = retryAfter;
  }
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const start = performance.now();
  let status: number | undefined;
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    status = response.status;
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const message =
        payload &&
        typeof payload === 'object' &&
        'error' in payload &&
        typeof payload.error === 'string'
          ? payload.error
          : `The server returned ${response.status}.`;
      if (path === '/api/end-report' && response.status === 429) {
        throw new ReportLimitError(message, Number(response.headers.get('Retry-After')) || 60);
      }
      throw new Error(message);
    }
    return (await response.json()) as T;
  } finally {
    console.info('[interview]', {
      stage: path,
      status,
      elapsedMs: Math.round(performance.now() - start),
    });
  }
}

export function requestFeedback(
  question: string,
  audioBase64: string,
  signal?: AbortSignal,
): Promise<Feedback> {
  return post('/api/feedback', { question, audioBase64 }, signal);
}

export async function requestPickFollowUp(
  body: PickFollowUpRequest,
  signal?: AbortSignal,
): Promise<PickFollowUpResponse> {
  const { candidates, followUpsAsked } = body;
  signal?.throwIfAborted();
  const local = pickFollowUp(candidates, followUpsAsked);
  if (local) return local;
  // Bound the entire request, including the upload, even if the server is unreachable.
  const deadline = AbortSignal.timeout(10_000);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    const result = await post<PickFollowUpResponse>('/api/pick-follow-up', body, requestSignal);
    if (
      result.next === 'done'
        ? !candidates.some((c) => c.required)
        : candidates.some((c) => c.id === result.next)
    )
      return result;
  } catch {
    signal?.throwIfAborted();
  }
  console.info('[interview]', {
    stage: 'fallback',
    outcome: deadline.aborted ? 'timeout' : 'error',
  });
  return fallbackFollowUp(candidates, followUpsAsked);
}

export interface SeniorityDive {
  headline: string;
  scopeEvidence: {
    tier: 'self' | 'team' | 'business';
    level: 'notShown' | 'partial' | 'strong';
    note: string;
    quote: string;
  }[];
  questionBreakdown: {
    realQuestion: string;
    yourAnswer: string;
    strongerMove: string;
    frame: string;
  }[];
  pushbackMoments: { frame: string; reframed: boolean }[];
  wordingIssues: { type: string; quote: string; note: string }[];
  overallSummary: string;
  fixIts: string[];
}

export interface EndReport {
  summary: { headline: string; overallSummary: string; topFixIts: string[] };
  deepDives: {
    behavioral?: (Feedback & { treeId: string; title: string })[];
    technical?: (Feedback & { treeId: string; title: string })[];
    seniority?: SeniorityDive;
  };
}

export function requestEndReport(
  answers: SessionAnswer[],
  signal: AbortSignal,
): Promise<EndReport> {
  return post(
    '/api/end-report',
    {
      answers: answers.map(({ treeId, question, audioBase64 }) => ({
        treeId,
        questionId: question.id,
        audioBase64,
      })),
    },
    signal,
  );
}
