import { redirect } from "next/navigation";
import { currentUserId } from "@project/auth";
import { ItinerariesWorkspace } from "@/components/ItinerariesWorkspace";

export const dynamic = "force-dynamic";

export default async function ItinerariesPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");

  return <ItinerariesWorkspace />;
}
