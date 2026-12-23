/** Segments a to g, clockwise from the top and the middle last, in a 10 by 18 cell. */
const SEGMENTS = [
  'M2 .6H8L6.9 2.4H3.1Z',
  'M9.2 1.2V8.6L8.3 8.9L7.4 8V3Z',
  'M9.2 9.4V16.8L7.4 15V10L8.3 9.1Z',
  'M2 17.4H8L6.9 15.6H3.1Z',
  'M.8 9.4V16.8L2.6 15V10L1.7 9.1Z',
  'M.8 1.2V8.6L1.7 8.9L2.6 8V3Z',
  'M2 9L3 8.1H7L8 9L7 9.9H3Z',
];
const GLYPHS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  O: 'abcdef',
  F: 'aefg',
  C: 'adef',
  P: 'abefg',
  ' ': '',
};

interface SevenSegmentProps {
  text: string;
  cells: number;
  /** The cell of the digit that is being set, from the left. */
  blinking?: number | null;
}

/** Digits as an LED display shows them, with the unlit segments faintly visible. */
export function SevenSegment({ text, cells, blinking }: SevenSegmentProps) {
  // A decimal point shares the cell of the digit before it.
  const glyphs = [...text.matchAll(/([^.])(\.?)/g)].map(([, glyph = ' ', point]) => ({
    glyph,
    point: point === '.',
  }));
  const padded = [
    ...Array.from({ length: Math.max(0, cells - glyphs.length) }, () => ({
      glyph: ' ',
      point: false,
    })),
    ...glyphs,
  ];
  return (
    <svg className="lb-seven" viewBox={`-1 0 ${cells * 13} 18`} role="img" aria-label={text.trim()}>
      <g transform="skewX(-6) translate(1 0)">
        {padded.map(({ glyph, point }, cell) => (
          <g
            key={cell}
            transform={`translate(${cell * 13} 0)`}
            data-blinks={cell === blinking || undefined}
          >
            {SEGMENTS.map((path, index) => (
              <path
                key={path}
                d={path}
                data-lit={GLYPHS[glyph]?.includes('abcdefg'.charAt(index)) || undefined}
              />
            ))}
            <circle cx="11.2" cy="16.6" r="1.1" data-lit={point || undefined} />
          </g>
        ))}
      </g>
    </svg>
  );
}
