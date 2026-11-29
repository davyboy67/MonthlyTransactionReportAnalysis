interface AreaGradientProps {
  /** From useSvgId; pass `url(#id)` as the Area's fill. */
  id: string;
  color: string;
}

/** The soft fade under every area line. Render it inside the chart. */
export function AreaGradient({ id, color }: AreaGradientProps) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="5%" stopColor={color} stopOpacity={0.22} />
        <stop offset="95%" stopColor={color} stopOpacity={0.02} />
      </linearGradient>
    </defs>
  );
}
