interface SocketProps {
  at: { x: number; y: number };
}

/** A BNC socket from the front: collar, bayonet pins, insulator and centre contact. */
export function Bnc({ at: { x, y }, ring }: SocketProps & { ring: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="38" fill={ring} />
      <circle r="38" fill="#000" opacity="0.12" />
      <rect x="-32" y="-5" width="64" height="10" rx="3" fill="#8b8d92" />
      <circle r="27" fill="#c9cbd0" />
      <circle r="27" fill="none" stroke="#74767b" strokeWidth="2" />
      <circle r="21" fill="#7d7f85" />
      <circle r="17.5" fill="#1a1b1d" />
      <circle r="15" fill="#e9e7df" />
      <circle r="6" fill="#c9a24a" />
      <circle r="2.8" fill="#241a08" />
      <path
        d="M-19 -17A25.5 25.5 0 0 1 17 -19"
        fill="none"
        stroke="#fff"
        strokeWidth="2.5"
        opacity="0.7"
      />
    </g>
  );
}

/** A binding post from the front: coloured base, black cap, and the hole for a banana plug. */
export function BindingPost({
  at: { x, y },
  color,
  radius,
}: SocketProps & { color: string; radius: number }) {
  const flutes = Array.from({ length: 16 }, (_, i) => (i * 360) / 16);
  return (
    <g transform={`translate(${x} ${y}) scale(${radius / 50})`}>
      <circle cy="5" r="55" fill="#000" opacity="0.35" />
      <circle r="50" fill={color} />
      <circle r="50" fill="none" stroke="#fff" strokeWidth="2" opacity="0.15" />
      <circle r="39" fill="#17181a" />
      {flutes.map((angle) => (
        <rect
          key={angle}
          x="-3"
          y="-40"
          width="6"
          height="9"
          rx="2"
          fill="#2c2e31"
          transform={`rotate(${angle})`}
        />
      ))}
      <circle r="29" fill="#202225" />
      <circle r="16" fill="#b9964c" />
      <circle r="11" fill="#070708" />
      <path
        d="M-22 -18A28 28 0 0 1 18 -22"
        fill="none"
        stroke="#fff"
        strokeWidth="2.5"
        opacity="0.25"
      />
    </g>
  );
}
