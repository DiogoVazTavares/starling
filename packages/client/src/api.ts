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

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `The server returned ${response.status}.`;
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export function requestFeedback(
  question: string,
  audioBase64: string,
  signal?: AbortSignal,
): Promise<Feedback> {
  return post('/api/feedback', { question, audioBase64 }, signal);
}

export function requestPickFollowUp(
  body: PickFollowUpRequest,
  signal?: AbortSignal,
): Promise<PickFollowUpResponse> {
  return post('/api/pick-follow-up', body, signal);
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
