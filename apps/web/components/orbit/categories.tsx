// Colour and icon for each kind of place, shared by cards and diagrams.

export type CategoryStyle = {
  label: string;
  dot: string; // fill on diagrams and number badges
  dotText: string; // number colour on top of `dot`
  tile: string; // Tailwind classes for the soft icon tile
  icon: string; // SVG path, 24×24 stroke icon
};

const BOOK = "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M9 7h6";
const DESK = "M3 10h18M5 10v9M19 10v9M8 10V6h8v4";
const CUP = "M5 8h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 9h1.5a2.5 2.5 0 0 1 0 5H17M8 2v3M12 2v3";
const FORK = "M7 2v9M4 2v5a3 3 0 0 0 6 0V2M7 11v11M17 2c-2 2-3 5-3 8h3v12";
const PIN = "M12 21s7-6.1 7-11.5a7 7 0 0 0-14 0C5 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z";

// Shades for the dark pages: lime for libraries, then white and greys, so the
// one accent stays lime.
const STYLES: Record<string, CategoryStyle> = {
  library: { label: "Library", dot: "#dafa9c", dotText: "#0f0f0f", tile: "bg-[#202020] text-[#dafa9c]", icon: BOOK },
  study_room: { label: "Study space", dot: "#ffffff", dotText: "#0f0f0f", tile: "bg-[#202020] text-white", icon: DESK },
  cafe: { label: "Café", dot: "#a1a1a1", dotText: "#0f0f0f", tile: "bg-[#202020] text-[#d4d4d4]", icon: CUP },
  coffee_shop: { label: "Coffee shop", dot: "#a1a1a1", dotText: "#0f0f0f", tile: "bg-[#202020] text-[#d4d4d4]", icon: CUP },
  restaurant: { label: "Restaurant", dot: "#5c5c5c", dotText: "#ffffff", tile: "bg-[#202020] text-[#a1a1a1]", icon: FORK },
};

const FALLBACK: CategoryStyle = { label: "Place", dot: "#3a3a3a", dotText: "#ffffff", tile: "bg-[#202020] text-[#a1a1a1]", icon: PIN };

export function categoryStyle(category: string): CategoryStyle {
  return STYLES[category] ?? { ...FALLBACK, label: category.replaceAll("_", " ") };
}

export function CategoryIcon({ category, size = 20 }: { category: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={categoryStyle(category).icon} />
    </svg>
  );
}
