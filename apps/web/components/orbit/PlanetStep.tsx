import type { ReactNode } from "react";

// One step of the planner, drawn as a planet on the line down the side of the
// form. A step's planet turns lime once it is done, and the step being answered
// (current) glows. See study-planner.css.
export function PlanetStep({
  id,
  title,
  note,
  done = false,
  current = false,
  children,
}: {
  id?: string;
  title: string;
  note?: string;
  done?: boolean;
  current?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="so-step" data-done={done || undefined} data-current={current || undefined}>
      <span className="so-planet" aria-hidden="true" />
      <div className="so-step__body">
        <h2 id={id} tabIndex={id ? -1 : undefined} className="so-step__title">
          {title}
          {note && <span>{note}</span>}
        </h2>
        {children}
      </div>
    </li>
  );
}
