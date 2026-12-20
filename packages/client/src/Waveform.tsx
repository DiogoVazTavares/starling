import styles from './Waveform.module.css';

const bars = Array.from({ length: 85 }, (_, i) => ({
  height:
    4 +
    Math.sin((i / 84) * Math.PI) ** 2 *
      (16 + 44 * Math.sin(i * 0.72) ** 2) *
      (0.6 + 0.4 * Math.cos(i * 0.29)),
  animationDelay: `${-i * 0.13}s`,
}));

export function Waveform({ recording = false }: { recording?: boolean }) {
  return (
    <div className={styles.wave} aria-hidden="true" data-recording={recording}>
      {bars.map((bar) => (
        <span key={bar.animationDelay} style={bar} />
      ))}
    </div>
  );
}
