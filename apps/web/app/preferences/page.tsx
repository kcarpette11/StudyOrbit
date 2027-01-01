import { redirect } from "next/navigation";
import { currentUserId } from "@project/auth";
import { getPreferences } from "@project/domain";
import { PreferencesForm } from "@/components/PreferencesForm";

export const dynamic = "force-dynamic";

// Load the signed-in user's saved preferences on the server. The form then
// sends changes to PUT /api/preferences; it never accepts a user id from the
// browser, so reads and writes stay scoped to the active session.
export default async function PreferencesPage() {
  const userId = await currentUserId();

  if (!userId) {
    redirect("/login");
  }

  const preferences = await getPreferences(userId);

  return (
    <div className="so-app">
      <header className="mb-6">
        <h1 className="text-[clamp(30px,4vw,40px)] leading-[1.05] tracking-[-0.03em] [font-family:'Funnel_Display',system-ui,sans-serif] font-normal">
          Preferences
        </h1>
        <p className="mt-2 max-w-[60ch] text-[#a1a1a1]">
          Your travel limits, what a study spot needs, and food. StudyOrbit uses these when it plans your day, and they stay tied to your account.
        </p>
      </header>
      <PreferencesForm initial={preferences} />
    </div>
  );
}
