import { memo } from 'react';

export const Landscape = memo(function Landscape() {
  let seed = 329;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 640 610" preserveAspectRatio="none" width="100%">
      <defs>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#f7dbab" />
          <stop offset="1" stopColor="#75aaa6" />
        </linearGradient>
        <filter id="paper">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".7"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <path
          id="swift"
          d="M-39 -18 Q-16 -16 -3 -4 Q3 -8 8 -6 L15 -7 L10 -3 Q24 -18 44 -15 Q20 -9 12 1 Q5 8 -6 6 L-23 13 L-16 5 L-24 4 L-8 0 Q-17 -10 -39 -18"
        />
      </defs>
      {Array.from({ length: 5 }, (_, i) => {
        const y = (x: number) =>
          308 +
          i * 38 +
          Math.sin(x / 86 + i * 2) * 34 +
          Math.sin(x / 31 + i) * 6 +
          Math.sin(x / 14) * 2 -
          Math.abs(x - 340) * (0.2 + i * 0.04);
        return (
          <path
            key={i.toString()}
            fill={['#dfb58f', '#a8aba0', '#779995', '#497a77', '#255a58'][i]}
            d={
              'M0 610 ' +
              Array.from(
                { length: 321 },
                (_, j) => `L${j * 2} ${y(j * 2) - rand() * (3 + i * 1.6)}`,
              ).join(' ') +
              'V610Z'
            }
          />
        );
      })}
      <path fill="url(#lake)" d="M0 422H640V610H0Z" />
      {Array.from({ length: 175 }, (_, i) => (
        <rect
          key={i.toString()}
          x={rand() * 640}
          y={423 + rand() * 184}
          width={rand() * 90}
          height={rand() * 2}
          fill="#fff0cb"
          opacity={rand() * 0.65}
        />
      ))}
      <path fill="#285854" d="M0 400L231 434H0M640 402L350 453H640" />
      {[1, -1].map((side) => (
        <g key={side} transform={side === 1 ? '' : 'translate(640 70) scale(-1 1)'} fill="#123d3b">
          <path d="M0 420L358 610H0Z" />
          {Array.from({ length: 105 }, (_, i) => {
            const x = rand() * 340,
              h = (350 - x) * (0.12 + rand() * 0.65);
            return (
              <path
                key={i.toString()}
                transform={`translate(${x} ${422 + x * 0.54}) scale(${h / 210} ${h / 100})`}
                d="M0 -100L-6 -73L-3 -74L-10 -58L-6 -60L-15 -39L-10 -42L-19 -19L-14 -20L-23 0H22L13 -23L19 -20L9 -44L14 -40L5 -62L9 -59L3 -76L6 -73Z"
              />
            );
          })}
        </g>
      ))}
      <g fill="#143a36" transform="translate(6 27) scale(.31 .65)">
        {[
          [192, 144, 0.92, -17],
          [274, 95, 0.65, 9],
          [332, 151, 0.47, -7],
          [135, 206, 0.48, 13],
          [383, 94, 0.32, -12],
          [474, 122, 0.24, 10],
          [258, 193, 0.27, 20],
        ].map(([x, y, s, a]) => (
          <use key={x} href="#swift" transform={`translate(${x} ${y}) rotate(${a}) scale(${s})`} />
        ))}
      </g>
      <path
        d="M0 0H640V610H0Z"
        filter="url(#paper)"
        opacity=".23"
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  );
});
