/** Where the screws of the nameplate are, and how far each happens to be turned. */
const SCREWS = [
  { top: 7, left: 7, turn: 24 },
  { top: 7, right: 7, turn: -38 },
  { bottom: 7, left: 7, turn: 71 },
  { bottom: 7, right: 7, turn: 8 },
];

/** A resistor's rings: 4.7 kΩ, 5 %. */
const RINGS = [
  { y: 48, color: '#f2c417' },
  { y: 55, color: '#8a4fc7' },
  { y: 62, color: '#d8342b' },
  { y: 73, color: '#c79a3a' },
];

const WIDTH = 200;

/** A wave that gets larger until the supply cuts off its tips. */
const TRACE = Array.from({ length: WIDTH + 1 }, (_, x) => {
  const wave = 16 * 1.9 ** ((x / WIDTH) * 2.2 - 0.4) * Math.sin((x / WIDTH) * Math.PI * 12);
  return `${x},${(52 - Math.max(-30, Math.min(30, wave))).toFixed(1)}`;
}).join(' ');

/** The name of the app, on a plate like the front of an instrument. */
export function Banner() {
  return (
    <header className="banner">
      {SCREWS.map(({ turn, ...at }) => (
        <svg key={turn} className="banner-screw" style={at} viewBox="-6 -6 12 12" aria-hidden>
          <circle r="5.5" fill="#8f9698" />
          <circle cx="-0.5" cy="-0.5" r="4.6" fill="#c9cfd0" />
          <path
            d="M-3.6 0 H3.6 M0 -3.6 V3.6"
            stroke="#3a4042"
            strokeWidth="1.5"
            transform={`rotate(${turn})`}
          />
        </svg>
      ))}
      <h1 className="banner-name" aria-label="LiveBench">
        <Name />
      </h1>
      <SignalPath />
    </header>
  );
}

/** The L is a supply lead and the B a signal wire, as in the icon. The i is an LED on its resistor. */
function Name() {
  return (
    <svg viewBox="0 0 446 122" height="100%" aria-hidden>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g strokeWidth="15" transform="translate(1.5 2.5)" stroke="rgb(0 0 0 / 0.35)">
          <path d="M12 20 V80 H46" />
          <path d="M195 80 V20 H212 C236 20 236 48 212 48 H195 M212 48 C242 48 242 80 212 80 H195" />
        </g>
        <g strokeWidth="15">
          <path d="M12 20 V80 H46" stroke="#ff6f61" />
          <path
            d="M195 80 V20 H212 C236 20 236 48 212 48 H195 M212 48 C242 48 242 80 212 80 H195"
            stroke="#5fb2ff"
          />
        </g>
      </g>
      <g>
        <path d="M71 24 V88" stroke="#c4cacc" strokeWidth="3" />
        <path
          d="M64 42 q-2 -5 3 -5 h8 q5 0 3 5 l-1 5 v24 l1 5 q2 5 -3 5 h-8 q-5 0 -3 -5 l1 -5 v-24 z"
          fill="#e3c797"
        />
        {RINGS.map(({ y, color }) => (
          <rect key={y} x="64.6" y={y - 4} width="12.8" height="4" fill={color} />
        ))}
        <path d="M62 27 V19 a9 9 0 0 1 18 0 V27 z" fill="#ff4a3d" />
        <rect x="60" y="25" width="22" height="4" rx="1" fill="#c92a20" />
        <path
          d="M66 20 a5 5 0 0 1 5 -6"
          stroke="#ffd9d2"
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
        />
      </g>
      <g className="banner-letters" fill="currentColor">
        <text x="87" y="87">
          ve
        </text>
        <text x="242" y="87">
          ench
        </text>
      </g>
      <text className="banner-line" x="5" y="116" fill="currentColor">
        Build it. Power it up. Stop time.
      </text>
    </svg>
  );
}

/** Printed on the plate as on a front panel: a signal goes in, is amplified, and clips. */
function SignalPath() {
  return (
    <svg
      className="banner-path"
      viewBox="0 0 520 124"
      preserveAspectRatio="xMaxYMid meet"
      aria-hidden
    >
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M46 62 H72 M72 62 l4 -7 l8 14 l8 -14 l8 14 l8 -14 l4 7 M112 62 H146" />
        <path d="M146 28 V96 L206 62 Z" />
        <path d="M128 62 V14 H158 M194 14 H226 V62 M158 7 H194 V21 H158 Z M206 62 H262" />
        <path d="M168 40 V26 M168 84 V104 M158 104 H178 M162 109 H174 M166 114 H170" />
      </g>
      <g fill="currentColor">
        <circle cx="128" cy="62" r="3.4" />
        <circle cx="226" cy="62" r="3.4" />
        <text x="26" y="98" textAnchor="middle" className="banner-legend">
          INPUT
        </text>
        <text x="167" y="66" textAnchor="middle" className="banner-legend">
          GAIN
        </text>
      </g>
      <circle cx="26" cy="62" r="19" fill="#23282a" />
      <circle cx="25" cy="61" r="16" fill="#aeb6b8" />
      <circle cx="26" cy="62" r="11" fill="#d5dadb" />
      <circle cx="26" cy="62" r="7.5" fill="#0b0d0e" />
      <rect
        x="262"
        y="4"
        width="256"
        height="116"
        rx="9"
        fill="#15191a"
        stroke="#59656a"
        strokeWidth="1.5"
      />
      <rect x="272" y="12" width="236" height="100" rx="5" fill="#04211d" />
      <g stroke="#2f6a5c" strokeWidth="0.8">
        {Array.from({ length: 9 }, (_, index) => 272 + 23.6 * (index + 1)).map((x) => (
          <path key={x} d={`M${x} 12 V112`} />
        ))}
        {[28.7, 45.3, 62, 78.7, 95.3].map((y) => (
          <path key={y} d={`M272 ${y} H508`} />
        ))}
      </g>
      <polyline
        transform={`translate(272 10) scale(${236 / WIDTH} 1)`}
        points={TRACE}
        fill="none"
        stroke="#facc15"
        strokeWidth="2.2"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
