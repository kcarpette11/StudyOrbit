// A small "finding places" loader: three stars, the middle one bigger, lit in
// turn from left to right with a nudge rightward (styles in so-app.css).
// Decorative; the status text beside it says what is happening.

// A four-point star on a 24-unit grid, also used for the dashboard orbit's stars.
export const STAR = "M12 0C12.9 6.6 17.4 11.1 24 12C17.4 12.9 12.9 17.4 12 24C11.1 17.4 6.6 12.9 0 12C6.6 11.1 11.1 6.6 12 0Z";

export function StarLoader() {
  return (
    <span className="so-stars" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <svg key={index} viewBox="0 0 24 24">
          <path d={STAR} />
        </svg>
      ))}
    </span>
  );
}
