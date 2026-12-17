import { redirect } from "next/navigation";

export default async function LegacyChartPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/app/charts?id=${encodeURIComponent(id)}`);
}

