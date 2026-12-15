import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUESTION_BANK, type QuestionTree } from '@starling/bank';
import { buildEndReport, ReportInputError } from './endReport.ts';
import { BadGeminiResponseError } from './gemini.ts';
import { seniorityScore, sessionSummary, technicalScore } from './reportRubric.ts';

const technical = QUESTION_BANK.filter((tree) => tree.category === 'technical');
const seniority = QUESTION_BANK.filter((tree) => tree.category === 'seniority');

function answers(tree: QuestionTree) {
  return [tree.main, tree.followUps[0]].map((question) => ({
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
