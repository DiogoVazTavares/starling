import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { EndReport } from './api.ts';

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
  const html = render({ summary, deepDives: { technical, seniority } });
  assert.match(
    html,
    /Session headline.*Add examples.*Technical.*Loading a page.*Seniority.*Team.*Not shown.*Start another/s,
  );
  assert.doesNotMatch(html, /Order-taker|frame-acceptance|notShown/);
  assert.doesNotMatch(render({ summary, deepDives: { technical } }), /Seniority/);
  assert.doesNotMatch(render({ summary, deepDives: { seniority } }), /Technical/);
});
