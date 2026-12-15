import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUESTION_BANK, type QuestionTree } from '@starling/bank';
import { GeminiLimitError as ReportLimitError } from './geminiLimits.ts';
import { ReportCache } from './reportCache.ts';
import { buildEndReport, ReportInputError } from './endReport.ts';
import { BadGeminiResponseError } from './gemini.ts';
import { behavioralScore, seniorityScore, sessionSummary, technicalScore } from './reportRubric.ts';

const technical = QUESTION_BANK.filter((tree) => tree.category === 'technical');
const seniority = QUESTION_BANK.filter((tree) => tree.category === 'seniority');

function answers(tree: QuestionTree) {
  return [tree.main, ...tree.followUps.slice(0, 1)].map((question) => ({
    treeId: tree.id,
    questionId: question.id,
    audioBase64: 'audio-' + question.id,
  }));
}

const score = {
  dimensions: ['Correctness', 'Completeness', 'Clarity'].map((name) => ({
    name,
    score: 3,
    note: 'Explain why.',
  })),
  overallSummary: 'Clear but incomplete.',
  interviewReady: false,
  fixIts: ['Describe the mechanism.'],
};
const scope = {
  headline: 'You showed individual ownership.',
  scopeEvidence: ['self', 'team', 'business'].map((tier) => ({
    tier,
    level: 'notShown',
    note: 'Give an example.',
    quote: '',
  })),
  questionBreakdown: [1, 2].map(() => ({
    realQuestion: 'Who decided?',
    yourAnswer: 'You deferred.',
    strongerMove: 'Explain your role.',
    frame: 'Order-taker',
  })),
  pushbackMoments: [{ frame: 'Order-taker', reframed: false }],
  wordingIssues: [],
  overallSummary: 'Be specific.',
  fixIts: ['Name the decision.'],
};
const summary = {
  headline: 'Good start.',
  overallSummary: 'Add detail.',
  topFixIts: ['Give examples.'],
};

test('Frontend technical scores each topic separately and summarizes only completed scores', async () => {
  const trees = [seniority[0], ...technical];
  const audioCalls: string[][] = [];
  let completed = 0;
  const report = await buildEndReport(
    { answers: trees.flatMap(answers) },
    async ({ schema, input }) => {
      if (schema === sessionSummary) {
        assert.equal(completed, trees.length);
        assert.equal(input.length, 1);
        const [part] = input;
        assert.equal(part.type, 'text');
        assert.doesNotMatch(part.text, /audio-/);
        assert.deepEqual(JSON.parse(part.text), [
          ...technical.map((tree) => ({
            category: 'technical',
            treeId: tree.id,
            title: tree.main.text,
            ...score,
          })),
          {
            category: 'seniority',
            trees: [{ treeId: trees[0].id, title: trees[0].main.text }],
            ...scope,
          },
        ]);
        return summary;
      }
      const audio = input.filter((part) => part.type === 'audio').map((part) => part.data);
      audioCalls.push(audio);
      const tree = trees.find((item) => audio[0] === 'audio-' + item.main.id);
      assert.ok(tree);
      assert.equal(schema, tree.category === 'technical' ? technicalScore : seniorityScore);
      assert.deepEqual(
        audio,
        answers(tree).map((item) => item.audioBase64),
      );
      for (const [i, question] of [tree.main, tree.followUps[0]].entries()) {
        const part = input[i * 2];
        assert.equal(part.type, 'text');
        assert.equal(JSON.parse(part.text).question, question.text);
      }
      await Promise.resolve();
      assert.equal(audioCalls.length, trees.length);
      completed++;
      return schema === technicalScore ? score : scope;
    },
  );
  assert.deepEqual(report.summary, summary);
  assert.deepEqual(report.deepDives.seniority, scope);
  assert.deepEqual(
    report.deepDives.technical?.map((row) => row.treeId),
    technical.map((tree) => tree.id),
  );
});

const behavioral = QUESTION_BANK.filter((tree) => tree.category === 'behavioral');
const story = {
  ...score,
  dimensions: ['STAR structure', 'Specificity & ownership', 'Relevance', 'Delivery'].map(
    (name) => ({ name, score: 4, note: 'Clear example.' }),
  ),
};

for (const [profile, seniorCount, techCount, storyCount] of [
  ['Culture-fit screen', 1, 0, 5],
  ['Full senior loop', 2, 3, 3],
] as const) {
  test(`${profile} scores each story separately before the summary`, async () => {
    const seniors = seniority.slice(0, seniorCount);
    const topics = technical.slice(0, techCount);
    const stories = behavioral.slice(0, storyCount);
    assert.equal(stories.length, storyCount);
    const trees = [...seniors, ...topics, ...stories];
    const expected = stories.map((tree) => ({ treeId: tree.id, title: tree.main.text, ...story }));
    const seniorScore = {
      ...scope,
      questionBreakdown: seniors.flatMap(() => scope.questionBreakdown),
    };
    let completed = 0;
    const report = await buildEndReport(
      { answers: trees.flatMap(answers) },
      async ({ schema, input }) => {
        if (schema === sessionSummary) {
          assert.equal(completed, 1 + techCount + storyCount);
          assert.equal(input.length, 1);
          const [part] = input;
          assert.equal(part.type, 'text');
          assert.deepEqual(JSON.parse(part.text), [
            ...expected.map((item) => ({ category: 'behavioral', ...item })),
            ...topics.map((tree) => ({
              category: 'technical',
              treeId: tree.id,
              title: tree.main.text,
              ...score,
            })),
            {
              category: 'seniority',
              trees: seniors.map((tree) => ({ treeId: tree.id, title: tree.main.text })),
              ...seniorScore,
            },
          ]);
          return summary;
        }
        completed++;
        if (schema === seniorityScore) return seniorScore;
        if (schema === technicalScore) return score;
        assert.equal(schema, behavioralScore);
        const audio = input.filter((part) => part.type === 'audio').map((part) => part.data);
        const tree = stories.find((item) => audio[0] === 'audio-' + item.main.id);
        assert.ok(tree);
        assert.deepEqual(
          audio,
          answers(tree).map((answer) => answer.audioBase64),
        );
        return story;
      },
      new ReportCache(),
    );
    assert.deepEqual(report.summary, summary);
    assert.deepEqual(report.deepDives.behavioral, expected);
    assert.deepEqual(report.deepDives.seniority, seniorScore);
    assert.equal(report.deepDives.technical?.length, techCount || undefined);
  });
}

test('rejects technical dimensions for a behavioral tree before summary', async () => {
  await assert.rejects(
    buildEndReport(
      { answers: answers(behavioral[0]) },
      async ({ schema }) => {
        assert.equal(schema, behavioralScore);
        return score;
      },
      new ReportCache(),
    ),
    BadGeminiResponseError,
  );
});

test('omits empty categories and scores all seniority trees together', async () => {
  const onlyTechnical = await buildEndReport(
    { answers: answers(technical[0]) },
    async ({ schema }) => (schema === technicalScore ? score : summary),
  );
  assert.deepEqual(Object.keys(onlyTechnical.deepDives), ['technical']);
  let calls = 0;
  const onlySeniority = await buildEndReport(
    { answers: seniority.slice(0, 2).flatMap(answers) },
    async ({ schema, input }) => {
      if (schema === sessionSummary) return summary;
      calls++;
      assert.equal(input.length, 8);
      return {
        ...scope,
        questionBreakdown: [...scope.questionBreakdown, ...scope.questionBreakdown],
      };
    },
  );
  assert.equal(calls, 1);
  assert.deepEqual(Object.keys(onlySeniority.deepDives), ['seniority']);
});

test('invalid inputs and malformed scores stop the pipeline', async () => {
  const [main, follow] = answers(technical[0]);
  for (const invalid of [[], [follow], [main, main], [{ ...main, audioBase64: '' }]]) {
    await assert.rejects(
      buildEndReport({ answers: invalid }, async () => assert.fail()),
      ReportInputError,
    );
  }
  await assert.rejects(
    buildEndReport({ answers: [main] }, async ({ schema }) => {
      assert.equal(schema, technicalScore);
      return { ...score, dimensions: score.dimensions.map((item) => ({ ...item, score: 6 })) };
    }),
    BadGeminiResponseError,
  );
  assert.equal(
    seniorityScore.safeParse({ ...scope, pushbackMoments: [{ frame: 'none', reframed: false }] })
      .success,
    false,
  );
  assert.equal(sessionSummary.safeParse({ ...summary, topFixIts: [] }).success, false);
});

test('retry shares pending scores and replaces only failed or invalid work', async () => {
  const cache = new ReportCache();
  const body = { answers: [...answers(technical[0]), ...answers(seniority[0])] };
  const original = structuredClone(body);
  let finish!: (value: typeof score) => void;
  const pending = new Promise<typeof score>((resolve) => {
    finish = resolve;
  });
  let technicalCalls = 0;
  let seniorityCalls = 0;
  let summaries = 0;
  const retry = () =>
    buildEndReport(
      body,
      async ({ schema }) => {
        if (schema === technicalScore) {
          technicalCalls++;
          return pending;
        }
        if (schema === seniorityScore) {
          seniorityCalls++;
          if (seniorityCalls === 1)
            return { ...scope, questionBreakdown: [scope.questionBreakdown[0]] };
          return scope;
        }
        if (++summaries === 1) throw new Error('Temporary failure');
        return summary;
      },
      cache,
    );
  await assert.rejects(retry(), /Incomplete seniority/);
  const second = retry();
  finish(score);
  await assert.rejects(second, /Temporary failure/);
  assert.deepEqual((await retry()).summary, summary);
  assert.deepEqual(body, original);
  assert.deepEqual([technicalCalls, seniorityCalls, summaries], [1, 2, 2]);
  body.answers[0].audioBase64 = 'changed';
  await retry();
  assert.equal(technicalCalls, 2);
});

test('429 pauses new calls and preserves scores until retry', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const cache = new ReportCache();
  let calls = 0;
  const retry = () =>
    buildEndReport(
      { answers: answers(technical[0]) },
      async ({ schema }) => {
        calls++;
        if (schema === technicalScore) return score;
        if (calls === 2)
          throw Object.assign(new Error('quota'), {
            status: 429,
            headers: new Headers({ 'Retry-After': '90' }),
          });
        return summary;
      },
      cache,
    );
  await assert.rejects(retry(), ReportLimitError);
  t.mock.timers.tick(89_000);
  await assert.rejects(retry(), ReportLimitError);
  assert.equal(calls, 2);
  t.mock.timers.tick(1000);
  assert.deepEqual((await retry()).summary, summary);
  assert.equal(calls, 3);
});

test('the SDK makes one request on 429 and logs no provider message or audio', async (t) => {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  t.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  });
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(JSON.stringify({ error: { code: 429, message: 'private-provider-message' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
      }),
  );
  const info = t.mock.method(console, 'info', () => {});
  const body = { answers: answers(technical[0]) };
  await assert.rejects(buildEndReport(body, undefined, new ReportCache()), ReportLimitError);
  assert.equal(fetch.mock.callCount(), 1);
  const logs = JSON.stringify(info.mock.calls.map((call) => call.arguments));
  assert.match(logs, /technical.*limit/);
  assert.doesNotMatch(logs, /private-provider-message|audio-/);
});

test('only the last disconnected report consumer cancels a shared score', async () => {
  const cache = new ReportCache();
  const first = new AbortController();
  const second = new AbortController();
  let requests = 0;
  let aborted = false;
  const run = (signal: AbortSignal) => {
    requests++;
    return new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => {
        aborted = true;
        reject(signal.reason);
      });
    });
  };
  const a = cache.get('technical', ['same'], run, first.signal);
  const b = cache.get('technical', ['same'], run, second.signal);
  first.abort();
  assert.equal(aborted, false);
  second.abort();
  assert.equal(aborted, true);
  await Promise.all([
    assert.rejects(a, { name: 'AbortError' }),
    assert.rejects(b, { name: 'AbortError' }),
  ]);
  assert.equal(requests, 1);
  assert.deepEqual(await cache.get('technical', ['same'], async () => score), score);
});
