import { redirect } from "next/navigation";
import { currentUserId } from "@project/auth";
import { StudyDayPlanner } from "@/components/StudyDayPlanner";

export const dynamic = "force-dynamic";

export default async function PlannerPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string | string[] }>;
}) {
  const userId = await currentUserId();
  if (!userId) redirect("/login");

  // The API validates calendar dates against UTC, so the input starts with
  // the same date boundary the backend uses.
  const todayUtc = new Date().toISOString().slice(0, 10);

  // ?request=<id> reopens a day that was saved but not finished.
  const { request } = await searchParams;
  const resumeRequestId = typeof request === "string" && request ? request : null;

  return <StudyDayPlanner today={todayUtc} resumeRequestId={resumeRequestId} />;
}
