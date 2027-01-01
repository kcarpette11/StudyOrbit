"use client";

import { useState, type MouseEvent } from "react";

// The sign-in hero's one motion: three labelled planets orbiting the centred
// words. A soft mask clears the middle so planets fade out before they reach
// the text. A pause button stops them; under reduced motion the still planets
// show instead.

const CX = 720;
const CY = 300;

const ORBITS = [
  { rx: 560, ry: 200, dur: 18, begin: -4, color: "#dafa9c", halo: 0.18, r: 8, label: "Focus 2 h", still: 20 },
  { rx: 640, ry: 240, dur: 28, begin: -15, color: "#ffffff", halo: 0.14, r: 9, label: "Coffee break", still: 165 },
  { rx: 680, ry: 270, dur: 40, begin: -9, color: "#8f8f8f", halo: 0.18, r: 10, label: "Library", still: 195, dash: true },
];

type Orbit = (typeof ORBITS)[number];

const ringPath = (o: Orbit) =>
  `M ${CX - o.rx} ${CY} a ${o.rx} ${o.ry} 0 1 0 ${2 * o.rx} 0 a ${o.rx} ${o.ry} 0 1 0 ${-2 * o.rx} 0`;

function stillPoint(o: Orbit) {
  const t = (o.still * Math.PI) / 180;
  return [Math.round(CX + o.rx * Math.cos(t)), Math.round(CY - o.ry * Math.sin(t))];
}

function Planet({ orbit }: { orbit: Orbit }) {
  const width = Math.round(orbit.label.length * 7 + 34);
  return (
    <g transform="rotate(10)">
      <circle r={orbit.r + 7} fill={orbit.color} opacity={orbit.halo} />
      <circle r={orbit.r} fill={orbit.color} />
      <g transform={`translate(${-width / 2} ${-orbit.r - 36})`}>
        <rect width={width} height="26" rx="13" className="so-tag" />
        <circle cx="13" cy="13" r="4" fill={orbit.color} />
        <text x="23" y="17.5">{orbit.label}</text>
      </g>
    </g>
  );
}

export function OrbitLayer() {
  return (
    <svg className="so-orbits" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <defs>
        <filter id="so-soft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="28" />
        </filter>
        <mask id="so-clear" maskUnits="userSpaceOnUse" x="0" y="0" width="1440" height="900">
          <rect width="1440" height="900" fill="#fff" />
          <rect x="350" y="-40" width="740" height="640" rx="200" fill="#000" filter="url(#so-soft)" />
        </mask>
      </defs>
      <g mask="url(#so-clear)">
        <g transform={`rotate(-10 ${CX} ${CY})`}>
          {ORBITS.map((o) => (
            <path key={o.rx} d={ringPath(o)} className={o.dash ? "so-ring so-ring--dash" : "so-ring"} />
          ))}
          <g className="so-moving">
            {ORBITS.map((o) => (
              <g key={o.rx}>
                <animateMotion dur={`${o.dur}s`} begin={`${o.begin}s`} repeatCount="indefinite" path={ringPath(o)} />
                <Planet orbit={o} />
              </g>
            ))}
          </g>
          <g className="so-still">
            {ORBITS.map((o) => {
              const [x, y] = stillPoint(o);
              return (
                <g key={o.rx} transform={`translate(${x} ${y})`}>
                  <Planet orbit={o} />
                </g>
              );
            })}
          </g>
        </g>
      </g>
    </svg>
  );
}

// Sits inside the hero's .wrap (on its right line); finds the layer through the section.
export function OrbitPause() {
  const [paused, setPaused] = useState(false);

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    const svg = event.currentTarget.closest("section")?.querySelector<SVGSVGElement>(".so-orbits");
    if (paused) svg?.unpauseAnimations?.();
    else svg?.pauseAnimations?.();
    setPaused(!paused);
  }

  return (
    <button
      className="so-pause"
      type="button"
      aria-pressed={paused}
      aria-label={paused ? "Play the orbit animation" : "Pause the orbit animation"}
      onClick={toggle}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {paused ? <path d="M5.5 3.5l7 4.5-7 4.5z" /> : <path d="M5 3.5h2v9H5zM9 3.5h2v9H9z" />}
      </svg>
    </button>
  );
}
