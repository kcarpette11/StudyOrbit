import { redirect } from "next/navigation";
import { auth } from "@project/auth";
import { HomeDashboard } from "@/components/HomeDashboard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  return <HomeDashboard userName={session.user.name} />;
}
