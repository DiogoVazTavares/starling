import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUESTION_BANK } from '@starling/bank';
import { type PickFollowUpRequest, requestPickFollowUp } from './api.ts';
import { remainingFollowUpCandidates, resolveQuestionById } from './followUpPool.ts';
import { assembleSessionTrees, INTERVIEW_PROFILES } from './profiles.ts';
import { formatProgressChrome } from './sessionPhases.ts';
import { completeAnswer, startProgress } from './sessionProgress.ts';

test('Frontend technical retains answers in order and resets picker history for each main', () => {
  const profile = INTERVIEW_PROFILES.find((p) => p.id === 'frontend-technical');
  assert.ok(profile);
  const trees = assembleSessionTrees(profile, QUESTION_BANK, { random: () => 0 });
  assert.equal(new Set(trees.map((tree) => tree.id)).size, 6);
  let progress = startProgress(trees);
  for (const [index, tree] of trees.entries()) {
    assert.equal(progress.treeIndex, index);
    assert.equal(progress.cursor.questionId, tree.main.id);
    assert.equal(progress.cursor.questionIndex, 0);
    assert.deepEqual(progress.cursor.history, []);
    assert.deepEqual(progress.cursor.askedIds, []);

    const followUp = tree.followUps[0];
    const main = completeAnswer(
      progress,
      profile.reportMode,
      tree.main,
      `main-${index}`,
      followUp.id,
      tree.followUps,
    );
    assert.equal(main.phase, 'ready');
    assert.equal(main.progress.cursor.questionId, followUp.id);
    assert.deepEqual(main.progress.cursor.askedIds, [tree.main.id]);
    assert.equal(
      formatProgressChrome({
        treeIndex: main.progress.treeIndex,
        treeCount: trees.length,
        questionIndex: main.progress.cursor.questionIndex,
        category: tree.category,
      }),
      `Tree ${index + 1} of 6 · ${index === 0 ? 'Seniority' : 'Technical'} · Question 2`,
    );

    const done = completeAnswer(
      main.progress,
      profile.reportMode,
      followUp,
      `follow-${index}`,
      'done',
      tree.followUps.slice(1),
    );
    assert.equal(done.phase, index === 5 ? 'finishing' : 'ready');
    progress = done.progress;
  }

  assert.deepEqual(
    progress.answers,
    trees.flatMap((tree, treeIndex) =>
      [tree.main, tree.followUps[0]].map((question, questionIndex) => ({
        treeId: tree.id,
        category: tree.category,
        theme: tree.theme,
        treeIndex,
        questionIndex,
        question,
        audioBase64: (questionIndex === 0 ? 'main-' : 'follow-') + treeIndex,
      })),
    ),
  );
  assert.deepEqual(startProgress(trees).answers, []);
});

test('drill completion shows feedback without keeping report audio', () => {
  const tree = QUESTION_BANK.find((entry) => entry.category === 'behavioral');
  assert.ok(tree);
  const result = completeAnswer(
    startProgress([tree]),
    'perAttempt',
    tree.main,
    'audio',
    'done',
    [],
  );
  assert.equal(result.phase, 'attemptFeedback');
  assert.deepEqual(result.progress.answers, []);
});

test('Frontend technical requests only open choices and keeps every required answer', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body: PickFollowUpRequest = JSON.parse(String(init.body));
    assert.equal(body.followUpsAsked, 0);
    const next = body.candidates.find((q) => !q.required);
    assert.ok(next);
    return Response.json({ next: next.id });
  });
  const profile = INTERVIEW_PROFILES.find((p) => p.id === 'frontend-technical');
  assert.ok(profile);
  const trees = assembleSessionTrees(profile, QUESTION_BANK, { random: () => 0 });
  let progress = startProgress(trees);
  for (let i = 0; i < 18; i++) {
    const { cursor, treeIndex } = progress;
    const tree = trees[treeIndex];
    const question = resolveQuestionById(tree, cursor.questionId);
    assert.ok(question);
    const candidates = remainingFollowUpCandidates(tree, [...cursor.askedIds, question.id]);
    const pick = await requestPickFollowUp({
      treeId: tree.id,
      answeredQuestionId: question.id,
      answeredQuestionText: question.text,
      audioBase64: 'audio',
      history: cursor.history,
      candidates,
      followUpsAsked: cursor.questionIndex,
    });
    const result = completeAnswer(
      progress,
      profile.reportMode,
      question,
      'audio',
      pick.next,
      candidates,
    );
    assert.equal(result.phase, i === 17 ? 'finishing' : 'ready');
    progress = result.progress;
  }
  assert.equal(fetch.mock.callCount(), 5);
  assert.equal(progress.answers.length, 18);
  for (const tree of trees) {
    const ids = progress.answers.filter((a) => a.treeId === tree.id).map((a) => a.question.id);
    assert.equal(new Set(ids).size, 3);
    for (const q of tree.followUps.filter((q) => q.required)) assert.ok(ids.includes(q.id));
  }
});

test('a failed picker upload falls back but ending a session cancels the answer', async (t) => {
  const tree = QUESTION_BANK.find((item) => item.category === 'technical');
  assert.ok(tree);
  const request = {
    treeId: tree.id,
    answeredQuestionId: tree.main.id,
    answeredQuestionText: tree.main.text,
    audioBase64: 'audio',
    history: [],
    candidates: tree.followUps,
    followUpsAsked: 0,
  };
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Offline');
  });
  const result = await requestPickFollowUp(request);
  assert.equal(result.next, tree.followUps.find((q) => q.required)?.id);
  await assert.rejects(requestPickFollowUp(request, AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 1);
});
