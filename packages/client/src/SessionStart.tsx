import { QUESTION_BANK } from '@starling/bank';
import { behavioralTreesForPicker } from './profiles';
import styles from './SessionStart.module.css';
import type { useSession } from './useSession';
import { Waveform } from './Waveform';

const drills = behavioralTreesForPicker(QUESTION_BANK);

export function SessionStart({ session }: { session: ReturnType<typeof useSession> }) {
  const { selectedProfile, profileOptions, error, stance } = session;
  const canStart = profileOptions.some(
    ({ profile, fillable }) => profile.id === selectedProfile.id && fillable,
  );
  return (
    <main className={styles.start}>
      <section className={styles.start__preview}>
        <div className={styles.start__profile}>
          <span aria-hidden="true">{selectedProfile.label}</span>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none">
            <path
              d="M3 6l5 5 5-5"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <select
            aria-label="Interview type"
            value={selectedProfile.id}
            onChange={(event) => session.setProfileId(event.target.value)}
          >
            {profileOptions.map(({ profile, fillable, reason }) => (
              <option key={profile.id} value={profile.id} disabled={!fillable}>
                {profile.label}
                {reason && ` — ${reason}`}
              </option>
            ))}
          </select>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h1>{selectedProfile.description}</h1>
          <p className={styles.start__description}>
            {stance === 'practice'
              ? 'Listen back and retry before you submit.'
              : 'Stopping the recording submits your answer.'}
            {selectedProfile.reportMode === 'endReport' && ' Get a report at the end.'}
          </p>
        </div>
        {error && <p role="alert">{error}</p>}
        <Waveform />
        <button
          className={styles.start__cta}
          type="button"
          disabled={!canStart}
          onClick={session.startSession}
        >
          Start session <span aria-hidden="true">→</span>
        </button>
      </section>
      <section className={styles.start__settings} aria-label="Session settings">
        <fieldset>
          <legend>Mode</legend>
          <div className={styles.start__modes}>
            {(['practice', 'simulation'] as const).map((mode) => (
              <button
                type="button"
                key={mode}
                aria-pressed={stance === mode}
                onClick={() => session.setStance(mode)}
              >
                {mode === 'practice' ? 'Practice' : 'Simulation'}
              </button>
            ))}
          </div>
        </fieldset>
        {selectedProfile.treePick === 'userOptional' && (
          <label>
            Question
            <select
              value={session.pickedTreeId}
              onChange={(event) => session.setPickedTreeId(event.target.value)}
            >
              <option value="random">Random question</option>
              {drills.map((tree) => (
                <option key={tree.id} value={tree.id}>
                  {tree.main.text}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
    </main>
  );
}
