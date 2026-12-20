import { QUESTION_BANK, type Question } from '@starling/bank';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type EndReport,
  type Feedback,
  ReportLimitError,
  requestEndReport,
  requestFeedback,
  requestPickFollowUp,
} from './api';
import { useRecorder } from './audio/useRecorder';
import { toMono16kWavBase64 } from './audio/wav';
import { remainingFollowUpCandidates, resolveQuestionById } from './followUpPool';
import {
  assembleSessionTrees,
  assessProfileFill,
  hasEndReport,
  INTERVIEW_PROFILES,
  type InterviewProfile,
} from './profiles';
import {
  formatProgressChrome,
  nextPhaseAfterStop,
  phaseAfterEndSession,
  type ReviewStance,
  type SessionPhase,
} from './sessionPhases';
import { completeAnswer, type SessionProgress, startProgress } from './sessionProgress';

export type { ReviewStance, SessionPhase };

export interface ProfileOption {
  profile: InterviewProfile;
  fillable: boolean;
  reason?: string;
}

/**
 * Session machine (020) for the single-entry shell.
 * After each submit, the session waits on picking (021); empty pools finish locally.
 */
export function useSession() {
  const recorder = useRecorder();
  const [phase, setPhase] = useState<SessionPhase>('start');
  const [profileId, setProfileId] = useState('behavioral-drill');
  const [stance, setStance] = useState<ReviewStance>('practice');
  const [pickedTreeId, setPickedTreeId] = useState<string | 'random'>('random');
  const [progress, setProgress] = useState<SessionProgress | null>(null);
  const [activeProfile, setActiveProfile] = useState<InterviewProfile | null>(null);
  const [activeStance, setActiveStance] = useState<ReviewStance>('practice');
  const [reviewBlob, setReviewBlob] = useState<Blob | null>(null);
  const [reviewUrl, setReviewUrl] = useState<string | null>(null);
  const [report, setReport] = useState<EndReport | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryDelay, setRetryDelay] = useState(0);
  useEffect(() => {
    if (!retryDelay) return;
    const timer = setTimeout(() => setRetryDelay(0), retryDelay * 1000);
    return () => clearTimeout(timer);
  }, [retryDelay]);
  const submittedAt = useRef<number | null>(null);
  useEffect(() => {
    if (submittedAt.current === null || (phase !== 'ready' && phase !== 'report')) return;
    console.info('[interview]', {
      stage: phase === 'ready' ? 'next-question' : 'report',
      elapsedMs: Math.round(performance.now() - submittedAt.current),
    });
    submittedAt.current = null;
  }, [phase]);

  const reviewUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (phase === 'finishing') setPhase('analyzing');
  }, [phase]);

  useEffect(() => {
    if (phase !== 'analyzing' || !hasEndReport(activeProfile) || !progress) return;
    const controller = new AbortController();
    requestEndReport(progress.answers, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setReport(result);
        setProgress(null);
        setPhase('report');
      },
      (cause) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ReportLimitError) setRetryDelay(cause.retryAfter);
        setError(describe(cause));
      },
    );
    return () => controller.abort();
  }, [phase, activeProfile, progress]);

  function retryReport() {
    setError(null);
    setPhase('finishing');
  }

  useEffect(() => {
    reviewUrlRef.current = reviewUrl;
  }, [reviewUrl]);

  useEffect(() => {
    return () => {
      if (reviewUrlRef.current) URL.revokeObjectURL(reviewUrlRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const profileOptions: ProfileOption[] = INTERVIEW_PROFILES.map((profile) => {
    const fill = assessProfileFill(profile, QUESTION_BANK);
    return fill.fillable
      ? { profile, fillable: true }
      : { profile, fillable: false, reason: fill.reason };
  });

  const selectedProfile =
    INTERVIEW_PROFILES.find((profile) => profile.id === profileId) ?? INTERVIEW_PROFILES[0];

  const clearReview = useCallback(() => {
    setReviewBlob(null);
    setReviewUrl((existing) => {
      if (existing) URL.revokeObjectURL(existing);
      return null;
    });
  }, []);

  const cancelInFlight = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const resetToStart = useCallback(() => {
    cancelInFlight();
    if (recorder.status === 'recording') {
      void recorder.stop().catch(() => {
        /* discard in-progress take */
      });
    }
    clearReview();
    setFeedback(null);
    setError(null);
    setProgress(null);
    setReport(null);
    setRetryDelay(0);
    submittedAt.current = null;
    setActiveProfile(null);
    setPhase(phaseAfterEndSession());
    window.scrollTo(0, 0);
  }, [cancelInFlight, clearReview, recorder]);

  // Prepare one draw for the preview and the session. A mode change keeps the same questions.
  const plan = useMemo(() => {
    if (phase !== 'start') return null;
    try {
      return {
        trees: assembleSessionTrees(selectedProfile, QUESTION_BANK, {
          treeId:
            selectedProfile.treePick === 'userOptional' && pickedTreeId !== 'random'
              ? pickedTreeId
              : undefined,
        }),
      };
    } catch (cause) {
      return { error: describe(cause) };
    }
  }, [phase, selectedProfile, pickedTreeId]);

  function startSession() {
    if (!plan?.trees?.length) return;
    setActiveProfile(selectedProfile);
    setActiveStance(stance);
    setProgress(startProgress(plan.trees));
    setFeedback(null);
    setError(null);
    clearReview();
    setPhase('ready');
    window.scrollTo(0, 0);
  }

  const tree = progress?.trees[progress.treeIndex] ?? null;
  const cursor = progress?.cursor;
  const question: Question | null =
    tree && cursor ? resolveQuestionById(tree, cursor.questionId) : null;

  const progressChrome =
    tree && cursor && progress
      ? formatProgressChrome({
          treeIndex: progress.treeIndex,
          treeCount: progress.trees.length,
          category: tree.category,
          questionIndex: cursor.questionIndex,
        })
      : null;

  const startRecording = useCallback(async () => {
    setError(null);
    setFeedback(null);
    clearReview();
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await recorder.start(controller.signal);
      if (controller.signal.aborted) return;
      setPhase('recording');
    } catch (cause) {
      if (controller.signal.aborted) return;
      setPhase('ready');
      setError(
        cause instanceof DOMException && cause.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow it in your browser to record an answer.'
          : describe(cause),
      );
    }
  }, [recorder, clearReview, cancelInFlight]);

  const submitBlob = useCallback(
    async (blob: Blob) => {
      if (!tree || !question || !activeProfile || !progress || !cursor) return;

      submittedAt.current = performance.now();
      setPhase('submitting');
      setError(null);
      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;

      const prior = cursor;

      try {
        const conversionStart = performance.now();
        const wavBase64 = await toMono16kWavBase64(blob);
        console.info('[interview]', {
          stage: 'conversion',
          elapsedMs: Math.round(performance.now() - conversionStart),
          base64Bytes: wavBase64.length,
        });
        if (controller.signal.aborted) return;

        if (activeProfile.reportMode === 'perAttempt') {
          const result = await requestFeedback(question.text, wavBase64, controller.signal);
          if (controller.signal.aborted) return;
          setFeedback(result);
        }

        setPhase('picking');

        const candidates = remainingFollowUpCandidates(tree, [...prior.askedIds, question.id]);
        const followUpsAsked = prior.questionIndex;
        const pick = await requestPickFollowUp(
          {
            treeId: tree.id,
            answeredQuestionId: question.id,
            answeredQuestionText: question.text,
            audioBase64: wavBase64,
            candidates,
            history: prior.history,
            followUpsAsked,
          },
          controller.signal,
        );

        if (controller.signal.aborted) return;

        clearReview();
        const result = completeAnswer(
          progress,
          activeProfile.reportMode,
          question,
          wavBase64,
          pick.next,
          candidates,
        );
        setProgress(result.progress);
        if (result.phase === 'ready') setFeedback(null);
        setPhase(result.phase);
      } catch (cause) {
        if (controller.signal.aborted) return;
        submittedAt.current = null;
        setError(describe(cause));
        // Keep review audio if conversion or per-attempt feedback fails.
        setPhase(activeStance === 'practice' && reviewUrl ? 'reviewing' : 'ready');
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [
      tree,
      question,
      activeProfile,
      activeStance,
      progress,
      cursor,
      reviewUrl,
      cancelInFlight,
      clearReview,
    ],
  );

  const stopRecording = useCallback(async () => {
    const signal = abortRef.current?.signal;
    try {
      const blob = await recorder.stop();
      if (signal?.aborted) return;
      const next = nextPhaseAfterStop(activeStance);
      if (next === 'reviewing') {
        setReviewBlob(blob);
        setReviewUrl(URL.createObjectURL(blob));
        setPhase('reviewing');
        return;
      }
      setReviewBlob(blob);
      await submitBlob(blob);
    } catch (cause) {
      if (signal?.aborted) return;
      setError(describe(cause));
      setPhase('ready');
    }
  }, [recorder, activeStance, submitBlob]);

  const reRecord = useCallback(() => {
    void startRecording();
  }, [startRecording]);

  const submitReview = useCallback(async () => {
    if (!reviewBlob) return;
    await submitBlob(reviewBlob);
  }, [reviewBlob, submitBlob]);

  const tryAgain = useCallback(() => {
    if (!tree) return;
    setFeedback(null);
    setError(null);
    setProgress(startProgress([tree]));
    clearReview();
    setPhase('ready');
  }, [clearReview, tree]);

  const endSession = useCallback(() => {
    resetToStart();
  }, [resetToStart]);

  return {
    phase,
    profileOptions,
    profileId,
    setProfileId,
    stance,
    setStance,
    pickedTreeId,
    setPickedTreeId,
    selectedProfile,
    tree,
    question,
    progressChrome,
    reviewUrl,
    feedback,
    report,
    retryReport,
    retryDelay,
    error,
    treeDone: phase === 'attemptFeedback',
    answers: progress?.answers ?? [],
    elapsedSeconds: recorder.elapsedSeconds,
    activeProfile,
    previewQuestion: plan?.trees?.[0]?.main,
    setupError: plan?.error,
    startSession,
    startRecording,
    stopRecording,
    reRecord,
    submitReview,
    tryAgain,
    backToStart: resetToStart,
    endSession,
  };
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
