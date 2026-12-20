import type { InterviewCategory, QuestionTree } from '@starling/bank';

export type ReportMode = 'endReport' | 'perAttempt';
export type TreePick = 'random' | 'userOptional';

export type ProfileSlot =
  | { type: 'count'; category: InterviewCategory; count: number }
  | { type: 'pinned'; treeIds: string[] };

export interface InterviewProfile {
  id: string;
  label: string;
  reportMode: ReportMode;
  treePick: TreePick;
  slots: ProfileSlot[];
}

export type ProfileFill = { fillable: true } | { fillable: false; reason: string };

export interface AssembleOptions {
  /** Optional tree id when `treePick` is `userOptional`. */
  treeId?: string;
  /** Injected RNG in [0, 1). Defaults to `Math.random`. */
  random?: () => number;
}

/** Four v1 presets from wayfinder ticket 019. */
export const INTERVIEW_PROFILES: (InterviewProfile & { description: string })[] = [
  {
    id: 'culture-fit',
    label: 'Culture-fit screen',
    description: 'Show how you work with others and handle setbacks.',
    reportMode: 'endReport',
    treePick: 'random',
    slots: [
      { type: 'count', category: 'seniority', count: 1 },
      { type: 'count', category: 'behavioral', count: 5 },
    ],
  },
  {
    id: 'frontend-technical',
    label: 'Frontend technical',
    description: 'Explain your frontend decisions and the trade-offs you made.',
    reportMode: 'endReport',
    treePick: 'random',
    slots: [
      { type: 'count', category: 'seniority', count: 1 },
      { type: 'count', category: 'technical', count: 5 },
    ],
  },
  {
    id: 'behavioral-drill',
    label: 'Behavioral drill',
    description: 'Tell one story from work and get feedback on your answer.',
    reportMode: 'perAttempt',
    treePick: 'userOptional',
    slots: [{ type: 'count', category: 'behavioral', count: 1 }],
  },
  {
    id: 'full-senior-loop',
    label: 'Full senior loop',
    description: 'Walk through your technical decisions, leadership, and impact.',
    reportMode: 'endReport',
    treePick: 'random',
    slots: [
      { type: 'count', category: 'seniority', count: 2 },
      { type: 'count', category: 'technical', count: 3 },
      { type: 'count', category: 'behavioral', count: 3 },
    ],
  },
];

const CATEGORY_LABEL: Record<InterviewCategory, string> = {
  behavioral: 'behavioral',
  technical: 'technical',
  seniority: 'seniority',
};

/** Whether the bank can fill every slot; underfilled presets stay visible but disabled. */
export function assessProfileFill(profile: InterviewProfile, bank: QuestionTree[]): ProfileFill {
  const plan = prepareProfile(profile, bank);
  return plan.fillable ? { fillable: true } : plan;
}

/** Reserve pins before any random draw, including draws from earlier slots. */
function prepareProfile(
  profile: InterviewProfile,
  bank: QuestionTree[],
): { fillable: true; available: Map<string, QuestionTree> } | { fillable: false; reason: string } {
  const available = new Map(bank.map((tree) => [tree.id, tree]));
  const required = new Map<InterviewCategory, number>();
  for (const slot of profile.slots) {
    if (slot.type === 'pinned') {
      for (const id of slot.treeIds) {
        if (!available.delete(id)) {
          if (bank.some((tree) => tree.id === id)) {
            return { fillable: false, reason: `Duplicate pinned tree ${id}` };
          }
          return { fillable: false, reason: `Missing pinned tree ${id}` };
        }
      }
      continue;
    }

    required.set(slot.category, (required.get(slot.category) ?? 0) + slot.count);
  }

  const counts = countByCategory([...available.values()]);
  for (const [category, count] of required) {
    const need = count - (counts[category] ?? 0);
    if (need > 0) {
      const noun = CATEGORY_LABEL[category];
      return {
        fillable: false,
        reason: `Needs ${need} more ${noun} tree${need === 1 ? '' : 's'}`,
      };
    }
  }

  return { fillable: true, available };
}

/**
 * Build the ordered session tree list from profile slots.
 * Random picks never repeat in the session. Hard-fails if the bank cannot fill.
 */
export function assembleSessionTrees(
  profile: InterviewProfile,
  bank: QuestionTree[],
  options: AssembleOptions = {},
): QuestionTree[] {
  const fill = prepareProfile(profile, bank);
  if (!fill.fillable) {
    throw new Error(`Profile ${profile.id} cannot fill: ${fill.reason}`);
  }

  const random = options.random ?? Math.random;
  const { available } = fill;
  const result: QuestionTree[] = [];

  if (profile.treePick === 'userOptional' && options.treeId) {
    const picked = bank.find((tree) => tree.id === options.treeId);
    if (!picked) {
      throw new Error(`Unknown tree id ${options.treeId}`);
    }
    return [picked];
  }

  for (const slot of profile.slots) {
    if (slot.type === 'pinned') {
      for (const id of slot.treeIds) {
        const pinned = bank.find((tree) => tree.id === id);
        if (!pinned) throw new Error(`Missing pinned tree ${id}`);
        result.push(pinned);
      }
      continue;
    }

    const pool = [...available.values()].filter((tree) => tree.category === slot.category);
    for (let i = 0; i < slot.count; i++) {
      if (pool.length === 0) {
        throw new Error(`Profile ${profile.id} cannot fill: empty ${slot.category} pool`);
      }
      const index = Math.floor(random() * pool.length);
      const [chosen] = pool.splice(index, 1);
      available.delete(chosen.id);
      result.push(chosen);
    }
  }

  return result;
}

function countByCategory(bank: QuestionTree[]): Partial<Record<InterviewCategory, number>> {
  const counts: Partial<Record<InterviewCategory, number>> = {};
  for (const tree of bank) {
    counts[tree.category] = (counts[tree.category] ?? 0) + 1;
  }
  return counts;
}

export function hasEndReport(profile: InterviewProfile | null): boolean {
  return profile?.reportMode === 'endReport';
}

/** Compact subtitle under each profile on the start screen. */
export function formatProfileSummary(profile: InterviewProfile): string {
  const parts: string[] = [];
  for (const slot of profile.slots) {
    if (slot.type === 'count') {
      parts.push(`${slot.count} ${CATEGORY_LABEL[slot.category]}`);
    } else {
      parts.push(`${slot.treeIds.length} pinned`);
    }
  }
  const report = hasEndReport(profile) ? 'end report' : 'feedback each attempt';
  return `${parts.join(' · ')} · ${report}`;
}

/** Behavioral trees offered in the optional drill picker. */
export function behavioralTreesForPicker(bank: QuestionTree[]): QuestionTree[] {
  return bank.filter((tree) => tree.category === 'behavioral');
}
