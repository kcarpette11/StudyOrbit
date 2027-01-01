"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Status =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "error"; message: string };

export function ProfileForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  // Computed from state, not stored
  const ready = email.trim() !== "" && name.trim() !== "";
  const submitting = status.kind === "submitting";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus({ kind: "submitting" });
    try {
      const res = await fetch("/api/me", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name }),
      });
      if (res.status === 201) {
        setEmail("");
        setName("");
        setStatus({ kind: "idle" });
        router.refresh();
        return;
      }
      const data = await res.json().catch(() => null);
      setStatus({
        kind: "error",
        message: data?.error?.message ?? "Something went wrong",
      });
    } catch {
      setStatus({
        kind: "error",
        message: "Network problem. Check your connection and try again.",
      });
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name"
      />
      <input
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email"
      />
      <button type="submit" disabled={!ready || submitting}>
        {submitting ? "Creating…" : "Create profile"}
      </button>
      {status.kind === "error" && <p role="alert">{status.message}</p>}
    </form>
  );
}
