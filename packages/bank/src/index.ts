import { BEHAVIORAL_TREES } from './behavioral.ts';
import { SENIORITY_TREES } from './seniority.ts';
import { TECHNICAL_TREES } from './technical.ts';
import type { Question, QuestionTree } from './types.ts';

export type {
  BehavioralTheme,
  InterviewCategory,
  Question,
  QuestionTree,
} from './types.ts';

/** Full question bank — behavioral + technical + seniority trees (018 / 027). */
export const QUESTION_BANK: QuestionTree[] = [
  ...BEHAVIORAL_TREES,
  ...TECHNICAL_TREES,
  ...SENIORITY_TREES,
];

export const MAX_FOLLOW_UPS = 2;

/** Reserve the last slots for required questions. Required questions can exceed the cap. */
export function pickFollowUp(
  candidates: readonly Pick<Question, 'id' | 'required'>[],
  asked: number,
  limit = MAX_FOLLOW_UPS,
): { next: string } | null {
  if (!candidates.length) return { next: 'done' };
  const required = candidates.filter((q) => q.required).sort(byId);
  if (
    required.length &&
    (required.length === candidates.length || required.length >= limit - asked)
  ) {
    return { next: required[0].id };
  }
  if (asked >= limit) return { next: 'done' };
  return null;
}

function byId(a: { id: string }, b: { id: string }) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Use the same fallback if Gemini or the connection to Starling fails. */
export function fallbackFollowUp(
  candidates: readonly Pick<Question, 'id' | 'required'>[],
  asked: number,
  limit = MAX_FOLLOW_UPS,
) {
  const sorted = [...candidates].sort(byId);
  const choice = sorted.find((q) => q.required) ?? (asked < limit ? sorted[0] : undefined);
  return choice ? { next: choice.id, reason: 'fallback' } : { next: 'done' };
}
