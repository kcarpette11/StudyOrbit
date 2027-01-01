// A north-up radar of search results around the user (or around the middle
// of the results when the user searched by city name). Numbers match the
// numbered result cards.

import { categoryStyle } from "./categories";
import { distanceMeters, formatMeters, niceCeil, project, spreadApart, type LatLng } from "./geo";

type RadarPlace = LatLng & { id: string; name: string; category: string };

export function PlaceRadar({
  center,
  centerIsUser,
  places,
  radiusMeters,
}: {
  center: LatLng;
  centerIsUser: boolean;
  places: RadarPlace[];
  radiusMeters: number;
}) {
  const cx = 190;
  const cy = 190;
  const maxRadius = 170;
  // Scale to the farthest result (not the whole search radius) so close-by
  // places don't pile up in the middle.
  const farthest = places.reduce((max, place) => Math.max(max, distanceMeters(center, place)), 0);
  const scale = Math.min(radiusMeters, niceCeil(Math.max(250, farthest * 1.1)));
  const rings = [0.25, 0.5, 1].map((fraction) => ({ r: maxRadius * fraction, label: formatMeters(scale * fraction) }));
  const placed = spreadApart(
    places.map((place, index) => ({
      ...place,
      number: index + 1,
      style: categoryStyle(place.category),
      ...project(center, place, { cx, cy, maxMeters: scale, maxRadius, minRadius: 22 }),
    })),
    24,
  );
  const legend = Array.from(new Map(placed.map((place) => [place.style.label, place.style.dot])).entries());

  return (
    <div>
      <svg
        role="img"
        aria-label={`Radar of ${places.length} places within ${formatMeters(radiusMeters)} of ${centerIsUser ? "your location" : "the search area"}; the outer ring is ${formatMeters(scale)}. Numbers match the result cards.`}
        viewBox="0 0 380 380"
        className="block h-auto w-full"
      >
        <circle cx={cx} cy={cy} r={maxRadius} fill="#0f0f0f" stroke="#262626" />
        {rings.slice(0, 2).map((ring) => (
          <circle key={ring.r} cx={cx} cy={cy} r={ring.r} fill="none" stroke="#262626" />
        ))}
        <g className="orbit-spin-fast" style={{ transformOrigin: "190px 190px" }}>
          <path d="M190 190 L190 20 A170 170 0 0 1 337 105 Z" fill="#dafa9c" opacity="0.06" />
          <line x1="190" y1="190" x2="337" y2="105" stroke="#dafa9c" strokeOpacity="0.4" strokeWidth="1.5" />
        </g>
        <g fontFamily="DM Mono, ui-monospace, monospace" fontSize="11" fontWeight="400" fill="#a1a1a1" textAnchor="middle">
          {rings.map((ring) => (
            <text key={ring.r} x={cx} y={cy - ring.r - 5}>{ring.label}</text>
          ))}
        </g>
        <circle cx={cx} cy={cy} r="18" fill="#dafa9c" opacity="0.14" />
        <circle cx={cx} cy={cy} r="7" fill="#dafa9c" stroke="#0f0f0f" strokeWidth="2" />
        <g fontFamily="DM Mono, ui-monospace, monospace" fontSize="11" fontWeight="500" textAnchor="middle">
          {placed.map((place) => (
            <g key={place.id}>
              <circle cx={place.x} cy={place.y} r="11" fill={place.style.dot} stroke="#0f0f0f" strokeWidth="1.5" />
              <text x={place.x} y={place.y + 4} fill={place.style.dotText}>{place.number}</text>
            </g>
          ))}
        </g>
      </svg>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-[#a1a1a1]" aria-hidden="true">
        {legend.map(([label, color]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
            {label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#dafa9c] ring-[3px] ring-[#dafa9c]/25" />
          {centerIsUser ? "You" : "Search area"}
        </li>
      </ul>
    </div>
  );
}
