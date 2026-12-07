interface BarDatum {
  label: string;
  value: number;
  color?: string;
}

export function HorizontalBarList({
  data,
  accentColor = '#e50914',
}: {
  data: BarDatum[];
  accentColor?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="bar-list">
      {data.map((item) => {
        const pct = Math.max(2, Math.round((item.value / max) * 100));
        return (
          <div key={item.label} className="bar-row">
            <div className="bar-meta">
              <span className="bar-label">{item.label}</span>
              <span className="bar-value">{item.value.toLocaleString()}</span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{ width: `${pct}%`, background: item.color ?? accentColor }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function TimelineChart({
  data,
  stroke = '#22d3ee',
}: {
  data: Array<{ timestamp: string; count: number }>;
  stroke?: string;
}) {
  if (data.length === 0) {
    return <div className="empty-chart">No timeline buckets in selected range</div>;
  }

  const width = 640;
  const height = 180;
  const padX = 28;
  const padY = 20;
  const maxVal = Math.max(1, ...data.map((d) => d.count));

  const points = data.map((d, i) => {
    const x = padX + (i / Math.max(1, data.length - 1)) * (width - padX * 2);
    const y = height - padY - (d.count / maxVal) * (height - padY * 2);
    return { x, y, ...d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height - padY} L ${points[0].x.toFixed(1)} ${height - padY} Z`;

  return (
    <div className="svg-chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="svg-chart" role="img" aria-label="24-hour SOC event timeline">
        <defs>
          <linearGradient id="socAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.35" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((ratio) => {
          const y = height - padY - ratio * (height - padY * 2);
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="rgba(148,163,184,0.14)"
              strokeDasharray="4 4"
            />
          );
        })}
        <path d={areaPath} fill="url(#socAreaGrad)" />
        <path d={linePath} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((p) => (
          <g key={p.timestamp}>
            <circle cx={p.x} cy={p.y} r="3.5" fill="#0b0f17" stroke={stroke} strokeWidth="2">
              <title>{`${new Date(p.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${p.count} events`}</title>
            </circle>
          </g>
        ))}
      </svg>
      <div className="timeline-axis">
        <span>{new Date(data[0].timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        <span>Peak: {maxVal} events / 2h</span>
        <span>{new Date(data[data.length - 1].timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
    </div>
  );
}
