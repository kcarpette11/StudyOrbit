// Places drawn as orbs around a centre (the starting point, or the chosen
// study spot), north up. Distance from the centre is real (scaled to fit), and
// so is the direction. The orbs drift gently; clicking one picks that place
// and opens its details (onSelect). Styles in study-planner.css.

import type { KeyboardEvent } from "react";
import { formatMeters, project, spreadApart, type LatLng } from "./geo";

type OrbitPoint = LatLng & { id: string; name: string };

// Icons drawn on a 24-unit grid, centred in the middle disc.
const CENTER_ICONS = {
  // an open book: the chosen study spot
  study: "M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z",
  // a location target: where the day starts
  start: "M12 8a4 4 0 1 1 0 8a4 4 0 1 1 0-8zM12 2v3M12 19v3M2 12h3M19 12h3",
};

export function DistanceOrbit({
  center,
  centerName,
  centerKind = "study",
  points,
  selectedId,
  openId = null,
  onSelect,
}: {
  center: LatLng;
  centerName: string;
  centerKind?: keyof typeof CENTER_ICONS;
  points: OrbitPoint[];
  selectedId: string;
  openId?: string | null;
  onSelect?: (id: string) => void;
}) {
  const cx = 220;
  const cy = 220;
  const maxRadius = 186;
  const minRadius = 46; // keeps every point clear of the centre
  const farthest = points.reduce((max, point) => Math.max(max, project(center, point, { cx, cy, maxMeters: 1, maxRadius: 1 }).meters), 0);
  // round up to the next 100 m so the places fill the rings instead of bunching in the middle
  const maxMeters = Math.max(100, Math.ceil((farthest * 1.1) / 100) * 100);
  const rings = [0.5, 1].map((fraction) => ({ r: maxRadius * fraction, label: formatMeters(maxMeters * fraction) }));

  const placed = spreadApart(
    points.map((point, index) => ({
      ...point,
      number: index + 1,
      ...project(center, point, { cx, cy, maxMeters, maxRadius, minRadius }),
    })),
    34,
  ).map((point) => {
    // spreading can nudge a point back toward the middle; push it out again
    const dx = point.x - cx;
    const dy = point.y - cy;
    const distance = Math.hypot(dx, dy) || 1;
    return distance >= minRadius ? point : { ...point, x: cx + (dx / distance) * minRadius, y: cy + (dy / distance) * minRadius };
  });
  const selected = placed.find((point) => point.id === selectedId);

  function onKey(event: KeyboardEvent<SVGGElement>, id: string) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onSelect?.(id);
  }

  return (
    <svg role="group" aria-label={`Places around ${centerName}, north up`} viewBox="0 0 440 440" className="so-orbit-map">
      <circle cx={cx} cy={cy} r={maxRadius} fill="#0f0f0f" stroke="#262626" />
      <circle cx={cx} cy={cy} r={rings[0].r} fill="none" stroke="#262626" />
      <g fontFamily="DM Mono, ui-monospace, monospace" fontSize="11" fill="#a1a1a1" textAnchor="middle" aria-hidden="true">
        {rings.map((ring) => (
          <text key={ring.r} x={cx} y={cy - ring.r + 16}>{ring.label}</text>
        ))}
        <text x={cx} y="24">N</text>
      </g>
      {selected && (
        <line x1={cx} y1={cy} x2={selected.x} y2={selected.y} stroke="#dafa9c" strokeWidth="2" strokeDasharray="4 4" aria-hidden="true" />
      )}
      <g aria-hidden="true">
        <circle cx={cx} cy={cy} r="30" fill="#dafa9c" opacity="0.12" />
        <circle cx={cx} cy={cy} r="20" fill="#dafa9c" />
        <path d={CENTER_ICONS[centerKind]} transform={`translate(${cx - 10.5} ${cy - 10.5}) scale(0.875)`} fill="none" stroke="#0f0f0f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      <g fontFamily="DM Mono, ui-monospace, monospace" fontWeight="500" fontSize="12" textAnchor="middle">
        {placed.map((point, index) => {
          const isSelected = point.id === selectedId;
          return (
            // the outer group drifts and the inner one grows on hover, so the two motions don't fight
            <g key={point.id} className="so-orb" style={{ animationDelay: `${-index * 0.6}s` }}>
              <g
                className="so-orb__hit"
                role={onSelect ? "button" : undefined}
                tabIndex={onSelect ? 0 : undefined}
                aria-label={`${point.number} ${point.name}, ${formatMeters(point.meters)}${isSelected ? ", selected" : ""}`}
                aria-expanded={onSelect ? openId === point.id : undefined}
                onClick={onSelect ? () => onSelect(point.id) : undefined}
                onKeyDown={onSelect ? (event) => onKey(event, point.id) : undefined}
              >
                <circle className="so-orb__focus" cx={point.x} cy={point.y} r={21} />
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={isSelected ? 15 : 12}
                  fill={isSelected ? "#dafa9c" : "#161616"}
                  stroke={isSelected ? "#0f0f0f" : "#8f8f8f"}
                  strokeWidth={isSelected ? 3 : 1.5}
                />
                <text x={point.x} y={point.y + 4} fill={isSelected ? "#0f0f0f" : "#ffffff"} aria-hidden="true">{point.number}</text>
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
