import type { EndReport, SeniorityDive } from './api';
import { FeedbackPanel } from './FeedbackPanel';
import styles from './seniority/ReportScreen.module.css';

const tiers = { self: 'Self', team: 'Team', business: 'Business' };
const levels = { notShown: 'Not shown', partial: 'Partial', strong: 'Strong' };

function NextSteps({ items }: { items: string[] }) {
  return (
    <ol className={styles.report__fixits}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ol>
  );
}

function SenioritySection({ dive }: { dive: SeniorityDive }) {
  const moments = dive.pushbackMoments;
  return (
    <section className={styles.report__decode}>
      <h2>Seniority</h2>
      <strong>{dive.headline}</strong>
      <div>{dive.overallSummary}</div>
      <div className={styles.report__ladder}>
        {dive.scopeEvidence.map(({ tier, level, note, quote }) => (
          <div className={styles.report__card} key={tier}>
            <strong>{tiers[tier]}</strong>
            <span className={styles.report__level}>{levels[level]}</span>
            <span>{note}</span>
            {quote && <p className={styles.report__quote}>“{quote}”</p>}
          </div>
        ))}
      </div>
      <h3>Pushback moments</h3>
      <div>
        {moments.length
          ? `Times you challenged the premise — ${moments.filter((item) => item.reframed).length} of ${moments.length}.`
          : 'No pushback in these questions.'}
      </div>
      <h3>Question breakdown</h3>
      {dive.questionBreakdown.map((item) => (
        <div key={item.realQuestion} className={styles.report__probe}>
          <strong>{item.realQuestion}</strong>
          <span>
            <b>Your answer</b> — {item.yourAnswer}
          </span>
          <span>
            <b>Stronger approach</b> — {item.strongerMove}
          </span>
        </div>
      ))}
      {dive.wordingIssues.length > 0 && (
        <>
          <h3>Wording to improve</h3>
          {dive.wordingIssues.map((item) => (
            <div key={item.quote}>
              <p className={styles.report__quote}>“{item.quote}”</p>
              {item.note}
            </div>
          ))}
        </>
      )}
      <h3>Next time</h3>
      <NextSteps items={dive.fixIts} />
    </section>
  );
}

export function EndReportScreen({
  report,
  onStartAnother,
}: {
  report: EndReport;
  onStartAnother: () => void;
}) {
  const { summary, deepDives } = report;
  return (
    <main className={styles.report}>
      <header>
        <p className={styles['report__section-title']}>Session summary</p>
        <h1 className={styles.report__headline}>{summary.headline}</h1>
        <p>{summary.overallSummary}</p>
        <h2 className={styles['report__section-title']}>What to practice next</h2>
        <NextSteps items={summary.topFixIts} />
      </header>
      {(['behavioral', 'technical'] as const).map((category) =>
        deepDives[category]?.length ? (
          <section key={category}>
            <h2>{category === 'behavioral' ? 'Behavioral' : 'Technical'}</h2>
            {deepDives[category].map((tree) => (
              <article key={tree.treeId}>
                <h3>{tree.title}</h3>
                <FeedbackPanel feedback={tree} />
              </article>
            ))}
          </section>
        ) : null,
      )}
      {deepDives.seniority && <SenioritySection dive={deepDives.seniority} />}
      <div className={styles.report__actions}>
        <button
          type="button"
          className={styles['report__action--primary']}
          onClick={onStartAnother}
        >
          Start another
        </button>
      </div>
    </main>
  );
}
