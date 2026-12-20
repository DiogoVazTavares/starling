import { Landscape } from './Landscape';
import { SessionRun } from './SessionRun';
import { SessionStart } from './SessionStart';
import styles from './StarlingApp.module.css';
import { useSession } from './useSession';

export function StarlingApp() {
  const session = useSession();
  const setup = session.phase === 'start';
  return (
    <div className={styles.app} data-phase={session.phase}>
      <div className={styles.app__landscape} aria-hidden="true">
        <Landscape />
      </div>
      <header className={styles.app__brand}>
        <img src="/favicon.svg" width="35" height="32" alt="" />
        Starling
      </header>
      {setup ? <SessionStart session={session} /> : <SessionRun session={session} />}
    </div>
  );
}
