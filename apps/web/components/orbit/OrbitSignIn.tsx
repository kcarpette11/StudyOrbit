import type { ReactNode } from "react";
import { OrbitLayer, OrbitPause } from "./OrbitLayer";
import "./sign-in.css";

// Full-screen sign-in page, built on the taste-skill kit that the signed-out
// layout loads (public/assets). Pass the sign-in form as `children`; give its
// buttons `githubButtonClass` with their provider marks for the look.
// No client hooks here, so it works in a server component page.

export const githubButtonClass = "btn btn--primary";

export function GitHubMark({ size = 20 }: { size?: number }) {
  return (
    <svg className="gh" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" />
    </svg>
  );
}

export function GoogleMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.9c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.38 38.05 46.98 31.95 46.98 24.55Z" />
      <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78l7.97-6.19Z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.14 1.45-4.89 2.3-8.17 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
    </svg>
  );
}

// One planned day, as the planner shows it. Example data, not a real plan.
const STEPS = [
  { time: "12:45", title: "Walk to Central Library", detail: "1.1 km · 15 min", chip: "Walk" },
  { time: "1:00", title: "Focus, quiet floor", detail: "Desks with power outlets", chip: "2 h", focus: true },
  { time: "3:00", title: "Lunch at a café nearby", detail: "Vegetarian options · 4 min walk", chip: "45 min" },
  { time: "3:45", title: "Focus, second block", detail: "Back at Central Library", chip: "1 h 30", focus: true },
];

function PlannerWindow() {
  return (
    <div className="ly-piece so-win" aria-hidden="true">
      <div className="so-win__bar">
        <span className="dots"><i /><i /><i /></span>
        <span>StudyOrbit · Plan a study day</span>
      </div>
      <div className="so-win__body">
        <div className="so-side">
          {["Home", "Plan a study day", "My itineraries", "Explore", "Preferences"].map((item) => (
            <span key={item} className={item === "Plan a study day" ? "is-on" : undefined}><i />{item}</span>
          ))}
        </div>
        <div className="so-main">
          <div className="so-head">
            <div>
              <p className="so-title">Thursday study day</p>
              <small>12:45 to 5:15 pm · 3 h 30 min of focus</small>
            </div>
            <span className="so-btn">Save the day</span>
          </div>
          <ol className="so-steps">
            {STEPS.map((step) => (
              <li key={step.time}>
                <time>{step.time}</time>
                <div><b>{step.title}</b><small>{step.detail}</small></div>
                <span className={step.focus ? "so-chip so-chip--focus" : "so-chip"}>{step.chip}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

export function OrbitSignIn({ children, error }: { children: ReactNode; error?: ReactNode }) {
  return (
    <>
      <header className="nav">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">Skip to content</a>
          <a className="nav__logo" href="#top"><span className="mark" data-mark="ring" aria-hidden="true" />StudyOrbit</a>
        </div>
      </header>
      <main id="top">
        <section className="hero hero--centred" data-enter="" aria-labelledby="hero-h">
          <OrbitLayer />
          <div className="wrap">
            <OrbitPause />
            <div className="hero-text">
              <div className="hero__c">
                <h1 id="hero-h">Study day planner for students</h1>
                <p className="hero__lead">
                  Pick the hours you have free. StudyOrbit finds a library or café within 5&nbsp;km, adds a coffee or lunch stop nearby and saves the day as a plan.
                </p>
                <div className="btn-row">{children}</div>
                <p className="hero__proof">Free. Signing in shares your name, photo and email with StudyOrbit.</p>
                {error && <p role="alert" className="so-error">{error}</p>}
              </div>
              <div
                className="hero__window"
                data-visual=""
                role="img"
                aria-label="A planned Thursday in StudyOrbit: a walk to the library, two focus blocks and a lunch break nearby"
              >
                <PlannerWindow />
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
