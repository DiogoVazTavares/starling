import type { Question, QuestionTree } from '@starling/bank';
import type { ReportMode } from './profiles.ts';
import { nextPhaseAfterPick } from './sessionPhases.ts';
import {
  advanceToQuestion,
  initialTreeCursor,
  recordAnswered,
  type TreeCursor,
} from './treeCursor.ts';

export interface SessionAnswer {
  treeId: string;
  category: QuestionTree['category'];
  theme?: string;
  treeIndex: number;
  questionIndex: number;
  question: Question;
  audioBase64: string;
}

export interface SessionProgress {
  trees: QuestionTree[];
  treeIndex: number;
  cursor: TreeCursor;
  answers: SessionAnswer[];
}

export function startProgress(trees: QuestionTree[]): SessionProgress {
  return { trees, treeIndex: 0, cursor: initialTreeCursor(trees[0]), answers: [] };
}

/** Commit audio and advance together, only after the picker succeeds. */
export function completeAnswer(
  progress: SessionProgress,
  mode: ReportMode,
  question: Question,
  audioBase64: string,
  next: string,
  candidates: Question[],
): { progress: SessionProgress; phase: 'ready' | 'attemptFeedback' | 'finishing' } {
  const { trees, treeIndex, cursor } = progress;
  const tree = trees[treeIndex];
  const answers =
    mode === 'endReport'
      ? [
          ...progress.answers,
          {
            treeId: tree.id,
            category: tree.category,
            theme: tree.theme,
            treeIndex,
            questionIndex: cursor.questionIndex,
            question,
            audioBase64,
          },
        ]
      : progress.answers;

  if (nextPhaseAfterPick(next) === 'ready') {
    const followUp =
      candidates.find((candidate) => candidate.id === next) ??
      [...candidates].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
    if (followUp) {
      return {
        progress: { ...progress, answers, cursor: advanceToQuestion(cursor, question, followUp) },
        phase: 'ready',
      };
    }
  }

  const nextTree = trees[treeIndex + 1];
  if (nextTree) {
    return {
      progress: { trees, treeIndex: treeIndex + 1, cursor: initialTreeCursor(nextTree), answers },
      phase: 'ready',
    };
  }
  return {
    progress: { ...progress, answers, cursor: recordAnswered(cursor, question) },
    phase: mode === 'endReport' ? 'finishing' : 'attemptFeedback',
  };
}
