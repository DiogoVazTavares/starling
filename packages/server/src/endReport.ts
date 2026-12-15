import { type InterviewCategory, QUESTION_BANK } from '@starling/bank';
import { geminiLimits } from './geminiLimits.ts';
import { ReportCache, type Stage } from './reportCache.ts';
import { z } from 'zod';
import { BadGeminiResponseError, getClient, MODEL } from './gemini.ts';
import {
  behavioralPrompt,
  behavioralScore,
  seniorityPrompt,
  seniorityScore,
  sessionSummary,
  summaryPrompt,
  technicalPrompt,
  technicalScore,
} from './reportRubric.ts';

const MAX_AUDIO_BASE64_CHARS = 18 * 1024 * 1024;
const requestBody = z.object({
  answers: z
    .array(
      z.object({
        treeId: z.string(),
        questionId: z.string(),
        audioBase64: z.string().min(1),
      }),
    )
    .min(1),
});

type Part =
  | { type: 'text'; text: string }
  | { type: 'audio'; data: string; mime_type: 'audio/wav' };
type ScoreRequest = { instruction: string; input: Part[]; schema: z.ZodObject };

async function score(
  { instruction, input, schema }: ScoreRequest,
  signal: AbortSignal,
): Promise<unknown> {
  const format = z.toJSONSchema(schema, { io: 'input' });
  delete format.$schema;
  const response = await getClient().interactions.create(
    {
      model: MODEL,
      system_instruction: instruction,
      input,
      response_format: { type: 'text', mime_type: 'application/json', schema: format },
    },
    { maxRetries: 0, signal },
  );
  try {
    return JSON.parse(response.output_text ?? '');
  } catch {
    throw new BadGeminiResponseError('Missing or invalid report JSON.');
  }
}

export class ReportInputError extends Error {
  readonly status: 400 | 413;

  constructor(message: string, status: 400 | 413 = 400) {
    super(message);
    this.status = status;
  }
}

type Group = {
  treeId: string;
  title: string;
  category: InterviewCategory;
  input: Part[];
  audioSize: number;
};

function groupAnswers(body: unknown) {
  const parsed = requestBody.safeParse(body);
  if (!parsed.success) throw new ReportInputError('Expected recorded answers.');
  const groups = new Map<string, Group>();
  const seen = new Set<string>();
  for (const [index, { treeId, questionId, audioBase64 }] of parsed.data.answers.entries()) {
    const tree = QUESTION_BANK.find((item) => item.id === treeId);
    if (!tree) throw new ReportInputError('Invalid report topic.');
    const question = [tree.main, ...tree.followUps].find((item) => item.id === questionId);
    if (!question || seen.has(questionId) || (!groups.has(treeId) && question !== tree.main)) {
      throw new ReportInputError('Invalid question sequence.');
    }
    seen.add(questionId);
    const group: Group = groups.get(treeId) ?? {
      treeId,
      title: tree.main.text,
      category: tree.category,
      input: [],
      audioSize: 0,
    };
    group.input.push(
      {
        type: 'text',
        text: JSON.stringify({ treeId, questionId, order: index + 1, question: question.text }),
      },
      { type: 'audio', data: audioBase64, mime_type: 'audio/wav' },
    );
    group.audioSize += audioBase64.length;
    groups.set(treeId, group);
  }
  return [...groups.values()];
}

const reports = new ReportCache(geminiLimits);

export function requestEndReport(body: unknown, signal: AbortSignal) {
  return buildEndReport(body, score, reports, signal);
}

export async function buildEndReport(
  body: unknown,
  run = score,
  cache = reports,
  session?: AbortSignal,
) {
  const groups = groupAnswers(body);
  const behavioral = groups.filter((group) => group.category === 'behavioral');
  const technical = groups.filter((group) => group.category === 'technical');
  const seniority = groups.filter((group) => group.category === 'seniority');
  // Apply the inline limit to each Gemini call, not the combined session upload.
  if (
    [...technical, ...behavioral].some((group) => group.audioSize > MAX_AUDIO_BASE64_CHARS) ||
    seniority.reduce((sum, group) => sum + group.audioSize, 0) > MAX_AUDIO_BASE64_CHARS
  ) {
    throw new ReportInputError('Too much audio for one report section.', 413);
  }

  async function validated<T extends z.ZodObject>(
    stage: Stage,
    schema: T,
    instruction: string,
    input: Part[],
  ) {
    const value = await cache.get(
      stage,
      input,
      async (signal) => {
        const result = schema.safeParse(await run({ schema, instruction, input }, signal));
        if (!result.success) throw new BadGeminiResponseError('Invalid report fields.');
        if (stage === 'seniority') {
          const scope = seniorityScore.parse(result.data);
          if (
            scope.questionBreakdown.length !== input.filter((part) => part.type === 'audio').length
          ) {
            throw new BadGeminiResponseError('Incomplete seniority breakdown.');
          }
        }
        return result.data;
      },
      session,
    );
    return schema.parse(value);
  }

  function scoreTrees<T extends z.ZodObject>(
    trees: Group[],
    category: 'behavioral' | 'technical',
    schema: T,
    prompt: string,
  ) {
    return Promise.all(
      trees.map(async ({ treeId, title, input }) => ({
        treeId,
        title,
        ...(await validated(category, schema, prompt, input)),
      })),
    );
  }

  const seniorityInput = seniority.flatMap((group) => group.input);
  const [behavioralScores, technicalScores, scope] = await Promise.all([
    scoreTrees(behavioral, 'behavioral', behavioralScore, behavioralPrompt),
    scoreTrees(technical, 'technical', technicalScore, technicalPrompt),
    seniority.length
      ? validated('seniority', seniorityScore, seniorityPrompt, seniorityInput)
      : undefined,
  ]);
  const blocks = [
    ...behavioralScores.map((item) => ({ category: 'behavioral', ...item })),
    ...technicalScores.map((item) => ({ category: 'technical', ...item })),
  ];
  const summary = await validated('summary', sessionSummary, summaryPrompt, [
    {
      type: 'text',
      text: JSON.stringify(
        scope
          ? [
              ...blocks,
              {
                category: 'seniority',
                trees: seniority.map(({ treeId, title }) => ({ treeId, title })),
                ...scope,
              },
            ]
          : blocks,
      ),
    },
  ]);
  return {
    summary,
    deepDives: {
      ...(behavioralScores.length > 0 && { behavioral: behavioralScores }),
      ...(technicalScores.length > 0 && { technical: technicalScores }),
      ...(scope && { seniority: scope }),
    },
  };
}
