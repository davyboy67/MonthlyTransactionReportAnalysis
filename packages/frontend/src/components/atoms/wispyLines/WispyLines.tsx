import type { Tone } from '../../../styles/tone';
import './WispyLines.css';

export type WispTone = Extract<Tone, 'income' | 'expenses' | 'savings'>;

/** Every strand ends at the height it starts, so none of them reads as a rising or falling trend. */
const STRANDS = [
  'M0 44 C 25 37, 50 37, 75 44 S 125 51, 150 44 S 200 37, 225 44 S 275 51, 300 44',
  'M0 54 C 25 61, 50 61, 75 54 S 125 47, 150 54 S 200 61, 225 54 S 275 47, 300 54',
  'M0 64 C 25 57, 50 57, 75 64 S 125 71, 150 64 S 200 57, 225 64 S 275 71, 300 64',
];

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
      {STRANDS.map(d => (
        <path key={d} className="wispy-lines__strand" d={d} />
      ))}
    </svg>
  );
}
