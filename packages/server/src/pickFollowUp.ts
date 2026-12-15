import { getClient, MissingApiKeyError } from './gemini.ts';
import { geminiLimits, GeminiLimitError, httpStatus } from './geminiLimits.ts';
import {
  PICKER_SYSTEM_INSTRUCTION,
  applyModelChoice,
  buildPickerPrompt,
  buildPickerSchema,
  deterministicFallback,
  parseModelNext,
  resolveBeforeModel,
  type PickFollowUpRequest,
  type PickFollowUpResult,
} from './picker.ts';

export type { PickFollowUpRequest, PickFollowUpResult } from './picker.ts';

const model = process.env.GEMINI_PICKER_MODEL ?? 'gemini-3.1-flash-lite';
const thinking = process.env.GEMINI_PICKER_THINKING ?? 'minimal';

export async function requestPickFollowUp(
  request: PickFollowUpRequest,
  session?: AbortSignal,
): Promise<PickFollowUpResult> {
  const { candidates, followUpsAsked } = request;
  const local = resolveBeforeModel(candidates, followUpsAsked);
  if (local) return local;

  session?.throwIfAborted();
  const deadline = AbortSignal.timeout(10_000);
  const signal = session ? AbortSignal.any([session, deadline]) : deadline;
  const started = performance.now();
  let outcome = 'success';
  let status: number | undefined;
  let calls = 0;
  try {
    geminiLimits.check(model);
    const client = getClient();
    calls++;
    const interaction = await client.interactions.create(
      {
        model,
        ...(thinking !== 'default' && { generation_config: { thinking_level: thinking } }),
        system_instruction: PICKER_SYSTEM_INSTRUCTION,
        input: [
          { type: 'text', text: buildPickerPrompt(request) },
          { type: 'audio', data: request.audioBase64, mime_type: 'audio/wav' },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: buildPickerSchema(candidates.map((c) => c.id)),
        },
      },
      { maxRetries: 0, signal },
    );
    status = 200;
    const next = parseModelNext(interaction.output_text ?? '');
    const pick = applyModelChoice(candidates, followUpsAsked, next);
    if ('reason' in pick && pick.reason === 'fallback') outcome = 'invalid';
    return pick;
  } catch (error) {
    status = httpStatus(error);
    if (session?.aborted) {
      outcome = 'cancelled';
      throw session.reason;
    }
    outcome = deadline.aborted ? 'timeout' : 'error';
    if (error instanceof MissingApiKeyError) throw error;
    if (error instanceof GeminiLimitError) outcome = 'paused';
    if (status === 429) {
      outcome = geminiLimits.record(model, error)?.daily ? 'daily-limit' : 'limit';
    }
    return deterministicFallback(candidates, followUpsAsked);
  } finally {
    console.info('[gemini]', {
      stage: 'picker',
      model,
      calls,
      fallback:
        outcome !== 'success' && outcome !== 'cancelled' && (calls > 0 || outcome === 'paused'),
      status,
      outcome,
      elapsedMs: Math.round(performance.now() - started),
    });
  }
}
