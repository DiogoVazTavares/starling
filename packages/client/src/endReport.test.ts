import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUESTION_BANK } from '@starling/bank';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { type EndReport, ReportLimitError, requestEndReport } from './api.ts';

test('report puts summary first, hides frame tags and omits absent categories', async (t) => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { EndReportScreen } = await vite.ssrLoadModule('/src/EndReportScreen.tsx');
  const render = (report: EndReport) =>
    renderToStaticMarkup(createElement(EndReportScreen, { report, onStartAnother() {} }));
  const summary = {
    headline: 'Session headline',
    overallSummary: 'Good start.',
    topFixIts: ['Add examples.'],
  };
  const seniority = {
    headline: 'Some ownership',
    overallSummary: 'Show more detail.',
    scopeEvidence: [{ tier: 'team', level: 'notShown', note: 'Give an example.', quote: '' }],
    questionBreakdown: [
      {
        realQuestion: 'Who decided?',
        yourAnswer: 'You waited.',
        strongerMove: 'Describe your role.',
        frame: 'Order-taker',
      },
    ],
    pushbackMoments: [{ frame: 'Order-taker', reframed: true }],
    wordingIssues: [
      { type: 'frame-acceptance', quote: 'I just did it', note: 'Explain your decision.' },
    ],
    fixIts: ['State your contribution.'],
  } satisfies NonNullable<EndReport['deepDives']['seniority']>;
  const technical = [
    {
      treeId: 'url',
      title: 'Loading a page',
      overallSummary: 'Clear explanation.',
      dimensions: [{ name: 'Clarity', score: 4, note: 'Easy to follow.' }],
      interviewReady: true,
      fixIts: ['Explain DNS.'],
    },
  ];
  const behavioral = ['Leading a team', 'Resolving conflict'].map((title) => ({
    ...technical[0],
    treeId: title,
    title,
    dimensions: [{ name: 'STAR structure', score: 3, note: 'Include the result.' }],
  }));
  assert.match(
    render({ summary, deepDives: { behavioral, technical, seniority } }),
    /Session headline.*Behavioral.*Leading a team.*STAR structure.*Resolving conflict.*Include the result.*Technical.*Seniority/s,
  );
  assert.doesNotMatch(render({ summary, deepDives: { behavioral, seniority } }), /Technical/);
  const html = render({ summary, deepDives: { technical, seniority } });
  assert.match(
    html,
    /Session headline.*Add examples.*Technical.*Loading a page.*Seniority.*Team.*Not shown.*Start another/s,
  );
  assert.doesNotMatch(html, /Behavioral|Order-taker|frame-acceptance|notShown/);
  assert.doesNotMatch(render({ summary, deepDives: { technical } }), /Seniority/);
  assert.doesNotMatch(render({ summary, deepDives: { seniority } }), /Technical/);
});

test('a report retry sends the same answers after a quota error', async (t) => {
  const tree = QUESTION_BANK.find((item) => item.category === 'technical');
  assert.ok(tree);
  const answers = [
    {
      treeId: tree.id,
      category: tree.category,
      treeIndex: 0,
      questionIndex: 0,
      question: tree.main,
      audioBase64: 'test-audio',
    },
  ];
  const sent: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    sent.push(init.body);
    return sent.length === 1
      ? Response.json({ error: 'Quota reached' }, { status: 429, headers: { 'Retry-After': '90' } })
      : Response.json({ summary: {}, deepDives: {} });
  });
  const retry = () => requestEndReport(answers, new AbortController().signal);
  await assert.rejects(
    retry(),
    (error) => error instanceof ReportLimitError && error.retryAfter === 90,
  );
  await retry();
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  assert.match(String(sent[1]), /test-audio/);
});
