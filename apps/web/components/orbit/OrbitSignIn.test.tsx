import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GitHubMark, OrbitSignIn, githubButtonClass } from "./OrbitSignIn";

afterEach(cleanup);

describe("OrbitSignIn", () => {
  it("leads with what StudyOrbit is and renders your sign-in button", () => {
    render(
      <OrbitSignIn>
        <button type="button" className={githubButtonClass}><GitHubMark />Sign in with GitHub</button>
      </OrbitSignIn>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Study day planner for students" })).toBeTruthy();
    expect(screen.getByText(/finds a library or café within 5/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in with GitHub" })).toBeTruthy();
  });

  it("drops the old slogan and feature chips", () => {
    render(<OrbitSignIn>{null}</OrbitSignIn>);
    expect(screen.queryByText(/in perfect orbit/i)).toBeNull();
    expect(screen.queryByText("Nearby-spot radar")).toBeNull();
  });

  it("announces an error when one is passed", () => {
    render(<OrbitSignIn error="GitHub sign-in was cancelled.">{null}</OrbitSignIn>);
    expect(screen.getByRole("alert").textContent).toBe("GitHub sign-in was cancelled.");
  });

  it("pauses and resumes the orbit animation", () => {
    render(<OrbitSignIn>{null}</OrbitSignIn>);
    const pause = screen.getByRole("button", { name: "Pause the orbit animation" });
    expect(pause.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(pause);
    const play = screen.getByRole("button", { name: "Play the orbit animation" });
    expect(play.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(play);
    expect(screen.getByRole("button", { name: "Pause the orbit animation" })).toBeTruthy();
  });
});
