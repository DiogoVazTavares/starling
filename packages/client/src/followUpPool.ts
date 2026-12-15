import type { Question, QuestionTree } from '@starling/bank';

/** Remaining follow-ups the picker may choose — asked ids already excluded. */
export function remainingFollowUpCandidates(
  tree: QuestionTree,
  askedIds: readonly string[],
): Question[] {
  const asked = new Set(askedIds);
  return tree.followUps.filter((q) => !asked.has(q.id));
}

export function resolveQuestionById(tree: QuestionTree, id: string): Question | null {
  if (tree.main.id === id) return tree.main;
  return tree.followUps.find((q) => q.id === id) ?? null;
}
