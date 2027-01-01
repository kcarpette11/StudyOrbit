// Draws one study day as a ring: the full circle is the request's time
// window, and each activity is a coloured slice in its scheduled place.

type RingItem = { id: string; itemType: string; startTime: string | null; endTime: string | null };

export const ACTIVITY_COLORS: Record<string, string> = {
  study: "#dafa9c",
  meal: "#ffffff",
  buffer: "#4a4a4a",
  transit: "#8f8f8f",
};

const LABELS: Record<string, string> = {
  study: "Focused study",
  meal: "Meal break",
  buffer: "Transition buffer",
  transit: "Travel",
};

function clockMinutes(value: string | null | undefined) {
  if (!value) return null;
  const match = value.match(/(?:T|^)(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function shortTime(total: number, withPeriod: boolean) {
  const hours = Math.floor(total / 60) % 24;
  const minutes = total % 60;
  const base = `${hours % 12 || 12}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}`;
  return withPeriod ? `${base} ${hours >= 12 ? "PM" : "AM"}` : base;
}

export function formatMinutes(minutes: number) {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  if (hours && rest) return `${hours}h ${rest}m`;
  if (hours) return `${hours}h`;
  return `${rest}m`;
}

export function DayRing({
  windowStart,
  windowEnd,
  items,
  size = 200,
}: {
  windowStart: string | null | undefined;
  windowEnd: string | null | undefined;
  items: RingItem[];
  size?: number;
}) {
  const start = clockMinutes(windowStart);
  const end = clockMinutes(windowEnd);
  if (start === null || end === null || end <= start) return null;
  const windowLength = end - start;

  const center = 110;
  const radius = 70;
  const circumference = 2 * Math.PI * radius;

  const slices = items
    .map((item) => {
      const from = clockMinutes(item.startTime);
      const to = clockMinutes(item.endTime);
      if (from === null || to === null || to <= from) return null;
      const clippedFrom = Math.max(start, from);
      const clippedTo = Math.min(end, to);
      if (clippedTo <= clippedFrom) return null;
      return { id: item.id, type: item.itemType, from: clippedFrom - start, length: clippedTo - clippedFrom };
    })
    .filter((slice): slice is NonNullable<typeof slice> => slice !== null);

  const totals = new Map<string, number>();
  for (const slice of slices) totals.set(slice.type, (totals.get(slice.type) ?? 0) + slice.length);
  const scheduled = [...totals.values()].reduce((sum, value) => sum + value, 0);
  const free = Math.max(0, windowLength - scheduled);
  const studyMinutes = totals.get("study") ?? 0;

  const legend = ["study", "meal", "buffer", "transit"]
    .filter((type) => totals.has(type))
    .map((type) => ({ type, label: LABELS[type], minutes: totals.get(type)! }));
  for (const [type, minutes] of totals) {
    if (!LABELS[type]) legend.push({ type, label: type.replaceAll("_", " "), minutes });
  }

  const summary = [
    ...legend.map((entry) => `${formatMinutes(entry.minutes)} ${entry.label.toLowerCase()}`),
    free ? `${formatMinutes(free)} free` : null,
  ].filter(Boolean).join(", ");

  const ticks = [0, 0.25, 0.5, 0.75].map((fraction, index) => {
    const angle = fraction * 2 * Math.PI;
    const r = 92;
    return {
      x: center + r * Math.sin(angle),
      y: center - r * Math.cos(angle) + 4,
      text: shortTime(start + Math.round(windowLength * fraction), index === 0),
    };
  });

  return (
    <div className="flex flex-wrap items-center gap-6 rounded-2xl border border-[#262626] bg-[#0f0f0f] p-4 sm:p-5">
      <svg
        role="img"
        aria-label={`Day ring for ${shortTime(start, true)} to ${shortTime(end, true)}: ${summary}`}
        width={size}
        height={size}
        viewBox="0 0 220 220"
        className="shrink-0"
      >
        <circle cx="110" cy="110" r="104" fill="none" stroke="#262626" strokeDasharray="2 8" />
        <circle cx={center} cy={center} r={radius} fill="none" stroke="#262626" strokeWidth="18" />
        {slices.map((slice) => {
          const length = (slice.length / windowLength) * circumference;
          const gap = length > 6 ? 2 : 0;
          const rotation = -90 + (slice.from / windowLength) * 360;
          return (
            <circle
              key={slice.id}
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={ACTIVITY_COLORS[slice.type] ?? "#8f8f8f"}
              strokeWidth="18"
              strokeDasharray={`${Math.max(1, length - gap)} ${circumference}`}
              transform={`rotate(${rotation} ${center} ${center})`}
            />
          );
        })}
        <g fontFamily="DM Mono, ui-monospace, monospace" fontSize="10" fontWeight="400" fill="#a1a1a1" textAnchor="middle">
          {ticks.map((tick) => (
            <text key={tick.text} x={tick.x} y={tick.y}>{tick.text}</text>
          ))}
        </g>
        <text x={center} y={center + 2} textAnchor="middle" fontFamily="Funnel Display, system-ui, sans-serif" fontSize="26" fontWeight="400" fill="#ffffff">
          {formatMinutes(studyMinutes)}
        </text>
        <text x={center} y={center + 20} textAnchor="middle" fontFamily="DM Mono, ui-monospace, monospace" fontSize="11" fill="#a1a1a1">
          focused study
        </text>
      </svg>

      <ul className="flex min-w-[180px] flex-1 flex-col gap-2.5" aria-hidden="true">
        {legend.map((entry) => (
          <li key={entry.type} className="flex items-center gap-2.5 text-sm text-white">
            <span className="h-3 w-3 rounded" style={{ background: ACTIVITY_COLORS[entry.type] ?? "#8f8f8f" }} />
            {entry.label}
            <span className="ml-auto font-semibold tabular-nums">{formatMinutes(entry.minutes)}</span>
          </li>
        ))}
        {free > 0 && (
          <li className="flex items-center gap-2.5 text-sm text-[#a1a1a1]">
            <span className="h-3 w-3 rounded border border-[#343434] bg-[#161616]" />
            Free time
            <span className="ml-auto font-semibold tabular-nums">{formatMinutes(free)}</span>
          </li>
        )}
      </ul>
    </div>
  );
}
