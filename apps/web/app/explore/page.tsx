import { redirect } from "next/navigation";
import { currentUserId } from "@project/auth";
import { ExploreVenues } from "@/components/ExploreVenues";

export const dynamic = "force-dynamic";

export default async function ExplorePage() {
  const userId = await currentUserId();

  if (!userId) {
    redirect("/login");
  }

  return <ExploreVenues />;
}
