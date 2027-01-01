
"use client";

import { useEffect } from "react";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Dashboard error:", error);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] items-center justify-center px-5">
      <section className="w-full max-w-md rounded-2xl border border-[#e8e6dd] bg-white p-8 text-center shadow-sm">
        <span className="text-4xl" aria-hidden="true">
          ✳
        </span>

        <h1 className="mt-4 text-xl font-semibold text-[#172b3a]">
          Something interrupted your study space.
        </h1>

        <p className="mt-3 text-sm leading-6 text-[#718078]">
          We couldn't load your dashboard right now. Please try again.
        </p>

        <button
          type="button"
          onClick={() => reset()}
          className="mt-6 rounded-xl bg-[#172b3a] px-5 py-3 text-sm font-medium text-white transition hover:bg-[#294354]"
        >
          Try again
        </button>
      </section>
    </main>
  );
}
