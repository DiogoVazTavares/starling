import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUESTION_BANK } from '@starling/bank';
import { requestPickFollowUp } from './pickFollowUp.ts';
import { GeminiLimitError, GeminiLimits } from './geminiLimits.ts';

const tree = QUESTION_BANK.find((t) => t.id === 'tech-browser-url-enter')!;
const request = {
  treeId: tree.id,
  answeredQuestionId: tree.main.id,
  answeredQuestionText: tree.main.text,
  candidates: tree.followUps,
  history: [],
  followUpsAsked: 0,
  audioBase64: 'private-audio',
};

test('a forced decision never reaches Gemini', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail());
  const result = await requestPickFollowUp({ ...request, followUpsAsked: 1 });
  assert.equal(result.next, tree.followUps[0].id);
  assert.equal(fetch.mock.callCount(), 0);
});

test('both the deadline and session cancellation abort the SDK fetch', async (t) => {
  process.env.GEMINI_API_KEY = 'test-key';
  let deadline = new AbortController();
  const controller = new AbortController();
  const signals: AbortSignal[] = [];
  t.mock.method(AbortSignal, 'timeout', () => deadline.signal);
  const fetch = t.mock.method(globalThis, 'fetch', async (req: Request) => {
    signals.push(req.signal);
    if (signals.length === 1) deadline.abort(new DOMException('Timed out', 'TimeoutError'));
    else controller.abort();
    req.signal.throwIfAborted();
    throw new Error('SDK did not cancel its request');
  });
  const info = t.mock.method(console, 'info', () => {});
  const result = await requestPickFollowUp(request);
  assert.equal(result.next, tree.followUps[0].id);
  assert.ok(signals[0].aborted);
  deadline = new AbortController();
  await assert.rejects(requestPickFollowUp(request, controller.signal), { name: 'AbortError' });
  assert.ok(signals[1].aborted);
  assert.equal(deadline.signal.aborted, false);
  assert.equal(fetch.mock.callCount(), 2);
  const logs = JSON.stringify(info.mock.calls.map((c) => c.arguments));
  assert.match(logs, /timeout.*cancelled/);
  assert.doesNotMatch(logs, /private-audio/);
});

test('daily limits stop calls only for the affected model until Pacific midnight', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-07-12T06:58:00Z') });
  const limits = new GeminiLimits();
  const error = Object.assign(new Error('quota'), {
    status: 429,
    error: {
      error: {
        details: [
          { violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] },
          { retryDelay: '12s' },
        ],
      },
    },
  });
  const limit = limits.record('picker', error);
  assert.equal(limit?.daily, true);
  assert.equal(limit.seconds, 120);
  limits.check('scorer');
  t.mock.timers.tick(119_000);
  assert.throws(() => limits.check('picker'), GeminiLimitError);
  t.mock.timers.tick(1000);
  limits.check('picker');
});

test('different audio can select different probes and invalid model IDs fall back', async (t) => {
  process.env.GEMINI_API_KEY = 'test-key';
  const choices = [tree.followUps[1].id, tree.followUps[2].id, 'invented'];
  const model = t.mock.method(globalThis, 'fetch', async (req: Request) => {
    const body = (await req.json()) as { input: { data: string }[] };
    const next = choices[Number(body.input[1].data)];
    return Response.json({
      id: 'test',
      status: 'completed',
      model: 'test',
      steps: [
        { type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ next }) }] },
      ],
    });
  });
  const selected = [];
  for (const audioBase64 of ['0', '1', '2']) {
    selected.push((await requestPickFollowUp({ ...request, audioBase64 })).next);
  }
  assert.deepEqual(selected, [choices[0], choices[1], tree.followUps[0].id]);
  assert.equal(model.mock.callCount(), 3);
});

test('429 causes one picker request, then immediate local fallback', async (t) => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(
      { error: { code: 429, message: 'quota', details: [{ retryDelay: '42s' }] } },
      { status: 429 },
    ),
  );
  for (let i = 0; i < 2; i++) {
    assert.equal((await requestPickFollowUp(request)).next, tree.followUps[0].id);
  }
  assert.equal(fetch.mock.callCount(), 1);
});
