// Small geometry helpers shared by the orbit diagrams.

export type LatLng = { lat: number; lng: number };

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line (great-circle) distance in metres. */
export function distanceMeters(a: LatLng, b: LatLng) {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

/** Compass bearing from a to b in radians (0 = north, clockwise). */
export function bearing(a: LatLng, b: LatLng) {
  const φ1 = toRadians(a.lat);
  const φ2 = toRadians(b.lat);
  const Δλ = toRadians(b.lng - a.lng);
  return Math.atan2(
    Math.sin(Δλ) * Math.cos(φ2),
    Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ),
  );
}

/**
 * Places `point` on a north-up diagram centred on `center`.
 * `maxMeters` maps to `maxRadius` pixels; anything further sits on the edge.
 */
export function project(
  center: LatLng,
  point: LatLng,
  options: { cx: number; cy: number; maxMeters: number; maxRadius: number; minRadius?: number },
) {
  const meters = distanceMeters(center, point);
  const ratio = Math.min(1, meters / Math.max(1, options.maxMeters));
  const radius = Math.max(options.minRadius ?? 0, ratio * options.maxRadius);
  const angle = bearing(center, point);
  return {
    x: options.cx + radius * Math.sin(angle),
    y: options.cy - radius * Math.cos(angle),
    meters,
  };
}

/** Average position, used as the radar centre when the user's location is unknown. */
export function centroid(points: LatLng[]): LatLng | null {
  if (points.length === 0) return null;
  const sum = points.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}

export function formatMeters(meters: number) {
  return meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`;
}

/** Rounds up to a friendly scale: 1, 2 or 5 × 10ⁿ metres. */
export function niceCeil(meters: number) {
  const exponent = Math.floor(Math.log10(Math.max(1, meters)));
  const base = 10 ** exponent;
  const step = [1, 2, 5, 10].find((factor) => factor * base >= meters) ?? 10;
  return step * base;
}

/**
 * Nudges markers apart so none overlap (at least `minDistance` px between
 * centres). Positions stay close to the true spot; it's a diagram, not a map.
 */
export function spreadApart<T extends { x: number; y: number }>(points: T[], minDistance: number, iterations = 40): T[] {
  const out = points.map((point) => ({ ...point }));
  for (let round = 0; round < iterations; round += 1) {
    let moved = false;
    for (let i = 0; i < out.length; i += 1) {
      for (let j = i + 1; j < out.length; j += 1) {
        let dx = out[j].x - out[i].x;
        let dy = out[j].y - out[i].y;
        let distance = Math.hypot(dx, dy);
        if (distance >= minDistance) continue;
        if (distance === 0) { dx = Math.cos(j); dy = Math.sin(j); distance = 1; }
        const push = (minDistance - distance) / 2;
        out[i].x -= (dx / distance) * push;
        out[i].y -= (dy / distance) * push;
        out[j].x += (dx / distance) * push;
        out[j].y += (dy / distance) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}
