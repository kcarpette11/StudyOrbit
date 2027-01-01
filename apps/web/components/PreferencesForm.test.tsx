// PreferencesForm as a screen reader and a keyboard meet it. Every query goes
// by role and accessible name, so if a query works, the name is real. The
// keyboard table these tests walk is in docs/specs/preferences/edit.md under
// "Keyboard and screen readers".
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PreferencesView } from "@project/domain";
import { PreferencesForm } from "./PreferencesForm";

const SAVED: PreferencesView = {
  maxCommuteMin: null,
  maxFoodWalkMin: 10,
  transitMode: "walk",
  needsWifi: false,
  needsOutlets: false,
  maxNoiseLevel: null,
  dietaryTags: [],
  bufferMin: 0,
};

// Stands in for PUT /api/preferences with one canned reply.
function replyWith(status: number, body: unknown) {
  const fetch = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PreferencesForm, by role and name", () => {
  it("names every control by its visible label", () => {
    render(<PreferencesForm initial={SAVED} />);

    screen.getByRole("combobox", { name: "Getting around" });
    screen.getByRole("spinbutton", {
      name: "Max commute (min)",
      description: "Leave blank for no limit.",
    });
    screen.getByRole("spinbutton", { name: "Max walk to food (min)" });
    screen.getByRole("spinbutton", { name: "Transit buffer (min)" });
  });

  it("puts the checkboxes in named groups", () => {
    render(<PreferencesForm initial={SAVED} />);

    const spot = screen.getByRole("group", { name: "A study spot needs" });
    within(spot).getByRole("checkbox", { name: "Wi-Fi" });
    within(spot).getByRole("checkbox", { name: "Outlets" });
    within(spot).getByRole("combobox", { name: "Loudest I can work in" });

    const food = screen.getByRole("group", { name: "Food" });
    for (const tag of ["vegetarian", "vegan", "halal", "kosher", "gluten-free"]) {
      within(food).getByRole("checkbox", { name: tag });
    }
  });

  it("keeps Save a Tab stop that says it is unavailable when there is nothing to save", async () => {
    const user = userEvent.setup();
    const fetch = replyWith(200, { preferences: SAVED });
    render(<PreferencesForm initial={SAVED} />);
    const save = screen.getByRole("button", { name: "Save preferences" });

    // 4 boxes and dropdowns, Wi-Fi, Outlets, noise, 5 food boxes, then Save.
    for (let i = 0; i < 13; i++) await user.tab();
    expect(document.activeElement).toBe(save);
    expect(save.getAttribute("aria-disabled")).toBe("true");

    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(fetch).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(save);
  });
});

describe("PreferencesForm, where focus goes", () => {
  it("moves focus to Save on Enter in a number box and keeps it there after the save", async () => {
    const user = userEvent.setup();
    replyWith(200, { preferences: { ...SAVED, maxFoodWalkMin: 15 } });
    render(<PreferencesForm initial={SAVED} />);
    const save = screen.getByRole("button", { name: "Save preferences" });
    // The region has to exist, empty, before the message arrives.
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");

    const walk = screen.getByRole("spinbutton", { name: "Max walk to food (min)" });
    await user.clear(walk);
    await user.type(walk, "15{Enter}");

    expect(await within(status).findByText("Preferences saved.")).toBeTruthy();
    expect(document.activeElement).toBe(save);
    expect(save.getAttribute("aria-disabled")).toBe("true");
  });

  it("announces a failed save and keeps focus on Save, ready to retry", async () => {
    const user = userEvent.setup();
    const message = "Max commute can't be more than 180 minutes.";
    replyWith(400, { error: { code: "VALIDATION", message } });
    render(<PreferencesForm initial={SAVED} />);
    const save = screen.getByRole("button", { name: "Save preferences" });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("");

    await user.type(screen.getByRole("spinbutton", { name: "Max commute (min)" }), "500");
    save.focus();
    await user.keyboard(" ");

    expect(await within(alert).findByText(message)).toBeTruthy();
    expect(document.activeElement).toBe(save);
    expect(save.getAttribute("aria-disabled")).toBe("false");
  });
});
