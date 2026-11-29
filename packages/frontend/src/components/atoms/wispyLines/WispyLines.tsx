import type { Tone } from '../../../styles/tone';
import './WispyLines.css';

export type WispTone = Extract<Tone, 'income' | 'expenses' | 'savings'>;

const STRANDS: Record<WispTone, readonly string[]> = {
  income: [
    'M0 112 C 70 106, 112 62, 172 58 S 262 28, 300 6',
    'M0 120 C 82 114, 122 76, 182 70 S 264 44, 300 26',
    'M26 120 C 94 116, 144 90, 200 84 S 272 62, 300 48',
  ],
  expenses: [
    'M0 18 C 62 16, 112 48, 162 62 S 252 100, 300 104',
    'M0 34 C 72 30, 118 62, 172 72 S 256 108, 300 114',
    'M14 52 C 84 48, 134 78, 186 88 S 264 116, 300 120',
  ],
  savings: [
    'M0 70 C 52 40, 102 40, 152 64 S 252 96, 300 58',
    'M0 86 C 56 58, 106 56, 156 80 S 254 110, 300 76',
    'M0 102 C 60 76, 110 72, 160 94 S 256 120, 300 94',
  ],
};

interface WispyLinesProps {
  tone: WispTone;
}

export function WispyLines({ tone }: WispyLinesProps) {
  return (
    <svg
      className="wispy-lines"
      data-tone={tone}
      viewBox="0 0 300 120"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {STRANDS[tone].map(d => (
        <path key={d} className="wispy-lines__strand" d={d} pathLength={1} />
      ))}
    </svg>
  );
}
