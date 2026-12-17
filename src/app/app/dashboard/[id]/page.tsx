import { redirect } from "next/navigation";

export default async function LegacyDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  await params;
  redirect("/app/dashboards");
}

