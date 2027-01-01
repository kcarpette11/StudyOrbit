import { redirect } from "next/navigation";
import { currentUserId, signIn } from "@project/auth";
import {
  GitHubMark,
  GoogleMark,
  githubButtonClass,
  OrbitSignIn,
} from "@/components/orbit/OrbitSignIn";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentUserId()) redirect("/");

  return (
    <OrbitSignIn>
      <form
        className="contents"
        action={async () => {
          "use server";
          await signIn("github", { redirectTo: "/" });
        }}
      >
        <button type="submit" className={githubButtonClass}>
          <GitHubMark />
          Sign in with GitHub
        </button>
      </form>
      <form
        className="contents"
        action={async () => {
          "use server";
          await signIn("google", { redirectTo: "/" });
        }}
      >
        <button type="submit" className={githubButtonClass}>
          <GoogleMark />
          Sign in with Google
        </button>
      </form>
    </OrbitSignIn>
  );
}
