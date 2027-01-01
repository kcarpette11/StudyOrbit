"use client";

// The form that edits the current user's study preferences
// (PUT /api/preferences). Its states and transitions are drawn in
// docs/specs/preferences/edit.md under "UI states", and its keyboard table
// under "Keyboard and screen readers" — if this file and the spec disagree,
// one of them is wrong.

import { useId, useRef, useState, type FormEvent } from "react";
// `import type` is erased at build time. A normal import from the domain
// package would drag the database client into the browser bundle.
import type { PreferencesView } from "@project/domain";
import "./orbit/so-app.css";

// The choices shown in the dropdowns and checkboxes. The server has its own
// copy of these lists and is the one that enforces them.
const TRANSIT_MODES = ["walk", "transit", "bike", "drive"] as const;
const NOISE_LEVELS = ["silent", "quiet", "moderate", "loud"] as const;
const DIETARY_TAGS = ["vegetarian", "vegan", "halal", "kosher", "gluten_free"] as const;

// What the inputs hold. Number inputs hold text so "blank" is representable.
type Fields = {
  maxCommuteMin: string; // blank = no limit
  maxFoodWalkMin: string;
  transitMode: string;
  needsWifi: boolean;
  needsOutlets: boolean;
  maxNoiseLevel: string; // "" = any
  dietaryTags: string[];
  bufferMin: string;
};

// API shape → input values (numbers become text, null becomes "").
const toFields = (p: PreferencesView): Fields => ({
  maxCommuteMin: p.maxCommuteMin === null ? "" : String(p.maxCommuteMin),
  maxFoodWalkMin: String(p.maxFoodWalkMin),
  transitMode: p.transitMode,
  needsWifi: p.needsWifi,
  needsOutlets: p.needsOutlets,
  maxNoiseLevel: p.maxNoiseLevel ?? "",
  dietaryTags: [...p.dietaryTags].sort(),
  bufferMin: String(p.bufferMin),
});

// A blank number box is sent as null, not 0, so the server can tell
// "no limit" from "zero" and reject a blank required field.
const numberOrNull = (text: string) => (text.trim() === "" ? null : Number(text));

// Input values → the JSON body for PUT /api/preferences.
const toBody = (f: Fields) => ({
  maxCommuteMin: numberOrNull(f.maxCommuteMin),
  maxFoodWalkMin: numberOrNull(f.maxFoodWalkMin),
  transitMode: f.transitMode,
  needsWifi: f.needsWifi,
  needsOutlets: f.needsOutlets,
  maxNoiseLevel: f.maxNoiseLevel === "" ? null : f.maxNoiseLevel,
  dietaryTags: f.dietaryTags,
  bufferMin: numberOrNull(f.bufferMin),
});

// One variable, one stop. "saving and showing an error" can't be written.
// The diagram's clean / dirty stops are not stored — they are computed by
// comparing the fields to what the server last confirmed.
type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "error"; message: string }
  | { kind: "saved" };

const NETWORK_ERROR = "Couldn't reach the server. Check your connection and try again.";

export function PreferencesForm({ initial }: { initial: PreferencesView }) {
  // saved  = what the server last confirmed (the baseline)
  // fields = what is in the inputs right now
  // status = where we are in the save round-trip
  const [saved, setSaved] = useState<Fields>(() => toFields(initial));
  const [fields, setFields] = useState<Fields>(saved);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const saveButton = useRef<HTMLButtonElement>(null);
  const commuteHint = useId();

  // Derived, never stored.
  const dirty = JSON.stringify(fields) !== JSON.stringify(saved);
  const saving = status.kind === "saving";
  const canSave = dirty && !saving;

  // Any edit leaves `error` and `saved`: the message described the previous
  // attempt, and the form no longer matches it.
  function edit(patch: Partial<Fields>) {
    setFields((f) => ({ ...f, ...patch }));
    setStatus((s) => (s.kind === "error" || s.kind === "saved" ? { kind: "idle" } : s));
  }

  // Add or remove one dietary tag. Sorted so that ticking then unticking a
  // box lands back on exactly the saved list (clean again).
  function toggleTag(tag: string, on: boolean) {
    const next = on ? [...fields.dietaryTags, tag] : fields.dietaryTags.filter((t) => t !== tag);
    edit({ dietaryTags: next.sort() });
  }

  // dirty → saving → saved | error
  async function submit(e: FormEvent) {
    e.preventDefault(); // stop the browser's own full-page form submit
    if (!canSave) return; // Enter key and double-click land here too.
    // Locking the fieldset disables whichever field has focus, which would
    // drop focus to the top of the page. Save stays focusable, so go there.
    saveButton.current?.focus();
    setStatus({ kind: "saving" });

    try {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(toBody(fields)),
      });
      // A crashed server can answer with HTML; don't let that throw past us.
      const body = await res.json().catch(() => null);

      if (res.ok && body?.preferences) {
        // The server's answer is the new baseline, so the form is clean again.
        const confirmed = toFields(body.preferences);
        setSaved(confirmed);
        setFields(confirmed);
        setStatus({ kind: "saved" });
      } else {
        setStatus({
          kind: "error",
          message: body?.error?.message ?? `The server answered ${res.status}. Try again.`,
        });
      }
    } catch {
      // fetch itself threw: server down, offline, connection dropped.
      setStatus({ kind: "error", message: NETWORK_ERROR });
    }
  }

  // Shared Tailwind class strings, in the soot and pale lime of the other
  // signed-in pages. Every control draws its own focus ring, and control
  // edges (#6b6b6b on #161616) keep the 3:1 contrast a control edge needs.
  const ring =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dafa9c]";
  const input = `mt-1.5 block h-12 w-full rounded-xl border border-[#6b6b6b] bg-[#0f0f0f] px-3.5 text-sm text-white [color-scheme:dark] disabled:opacity-60 ${ring}`;
  const label = "block text-[13px] font-medium text-[#a1a1a1]";
  const section = "grid gap-5 px-5 py-6 sm:px-7 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8";
  const tile = (on: boolean) =>
    `flex cursor-pointer items-center gap-3 rounded-2xl px-4 py-3.5 text-sm font-semibold text-white transition ${
      on ? "border-2 border-[#dafa9c] bg-[#dafa9c]/10" : "border border-[#6b6b6b] bg-[#0f0f0f] hover:bg-[#202020]"
    }`;
  const pill = (on: boolean) =>
    `inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm transition ${
      on ? "border-2 border-[#dafa9c] bg-[#dafa9c]/10 font-semibold text-[#dafa9c]" : "border border-[#6b6b6b] bg-[#0f0f0f] text-white hover:bg-[#202020]"
    }`;

  return (
    // noValidate: skip the browser's built-in bubbles so every rule and
    // message comes from the API.
    <form onSubmit={submit} noValidate className="overflow-hidden rounded-[20px] border border-[#262626] bg-[#161616] text-white">
      {/* Disabling the fieldset locks every input inside it while saving. */}
      <fieldset disabled={saving} className="divide-y divide-[#262626]">
        <div className={section}>
          <div>
            <h2 className="text-base font-semibold text-white">Getting around</h2>
            <p className="mt-1 text-[13px] leading-5 text-[#a1a1a1]">How you travel, and how far you&apos;re willing to go.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>
              Getting around
              <select
                value={fields.transitMode}
                onChange={(e) => edit({ transitMode: e.target.value })}
                className={`${input} capitalize`}
              >
                {TRANSIT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <label className={label}>
                Max commute (min)
                <input
                  type="number"
                  inputMode="numeric"
                  value={fields.maxCommuteMin}
                  onChange={(e) => edit({ maxCommuteMin: e.target.value })}
                  aria-describedby={commuteHint}
                  className={input}
                />
              </label>
              {/* Outside the label so it is read after the name, not as part
                  of it. A placeholder would vanish once the box holds a number. */}
              <p id={commuteHint} className="mt-1.5 text-xs text-[#a1a1a1]">
                Leave blank for no limit.
              </p>
            </div>
            <label className={label}>
              Max walk to food (min)
              <input
                type="number"
                inputMode="numeric"
                value={fields.maxFoodWalkMin}
                onChange={(e) => edit({ maxFoodWalkMin: e.target.value })}
                className={input}
              />
            </label>
            <label className={label}>
              Transit buffer (min)
              <input
                type="number"
                inputMode="numeric"
                value={fields.bufferMin}
                onChange={(e) => edit({ bufferMin: e.target.value })}
                className={input}
              />
            </label>
          </div>
        </div>

        <div className={section}>
          <div>
            <h2 className="text-base font-semibold text-white">Study spot</h2>
            <p className="mt-1 text-[13px] leading-5 text-[#a1a1a1]">What a place needs before we suggest it.</p>
          </div>
          {/* A legend names the group, so a screen reader says "A study spot
              needs" on the way in instead of a bare "Wi-Fi, checkbox". */}
          <fieldset className="space-y-4">
            <legend className="mb-2.5 text-[13px] font-medium text-[#a1a1a1]">A study spot needs</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className={tile(fields.needsWifi)}>
                <input
                  type="checkbox"
                  checked={fields.needsWifi}
                  onChange={(e) => edit({ needsWifi: e.target.checked })}
                  className={`h-[18px] w-[18px] accent-[#dafa9c] ${ring}`}
                />
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="text-[#dafa9c]">
                  <path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01" />
                </svg>
                Wi-Fi
              </label>
              <label className={tile(fields.needsOutlets)}>
                <input
                  type="checkbox"
                  checked={fields.needsOutlets}
                  onChange={(e) => edit({ needsOutlets: e.target.checked })}
                  className={`h-[18px] w-[18px] accent-[#dafa9c] ${ring}`}
                />
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="text-[#dafa9c]">
                  <path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4" />
                </svg>
                Outlets
              </label>
            </div>
            <label className={label}>
              Loudest I can work in
              <select
                value={fields.maxNoiseLevel}
                onChange={(e) => edit({ maxNoiseLevel: e.target.value })}
                className={`${input} capitalize`}
              >
                <option value="">Any</option>
                {NOISE_LEVELS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
        </div>

        <div className={section}>
          <div>
            <h2 className="text-base font-semibold text-white">Meals &amp; breaks</h2>
            <p className="mt-1 text-[13px] leading-5 text-[#a1a1a1]">Used when you add a meal or coffee break.</p>
          </div>
          <fieldset>
            <legend className="mb-2.5 text-[13px] font-medium text-[#a1a1a1]">Food</legend>
            <div className="flex flex-wrap gap-2">
              {DIETARY_TAGS.map((tag) => {
                const on = fields.dietaryTags.includes(tag);
                return (
                  <label key={tag} className={pill(on)}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => toggleTag(tag, e.target.checked)}
                      className={`accent-[#dafa9c] ${ring}`}
                    />
                    {tag.replace("_", "-")}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#262626] bg-[#121212] px-5 py-4 sm:px-7">
        <div className="min-w-0 flex-1">
          {/* Both live regions are on the page from the first paint, empty, and
              only their contents change: a region that arrives already holding
              its message is often not announced. */}
          <div role="alert">
            {status.kind === "error" && (
              <p className="rounded-xl border border-[#f97066] px-3 py-2 text-sm text-[#fecdca]">
                {status.message}
              </p>
            )}
          </div>
          <div role="status">
            {status.kind === "saved" && (
              <p className="flex items-center gap-2 text-sm font-medium text-[#dafa9c]">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#dafa9c]" />
                Preferences saved.
              </p>
            )}
          </div>
          {dirty && status.kind !== "error" && (
            <p className="flex items-center gap-2 text-sm text-[#a1a1a1]">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-white" />
              You have unsaved changes
            </p>
          )}
        </div>
        {/* aria-disabled, not disabled: a disabled button leaves the Tab
            order, and one that disables while focused drops focus to the top
            of the page. submit() already refuses when there's nothing to save. */}
        <button
          ref={saveButton}
          type="submit"
          aria-disabled={!canSave}
          className={`h-11 rounded-full bg-[#dafa9c] px-6 text-[15px] font-semibold text-[#0f0f0f] transition-transform active:scale-[0.97] aria-disabled:cursor-not-allowed aria-disabled:bg-[#202020] aria-disabled:text-[#a1a1a1] aria-disabled:active:scale-100 ${ring}`}
        >
          {saving ? "Saving…" : "Save preferences"}
        </button>
      </div>
    </form>
  );
}
