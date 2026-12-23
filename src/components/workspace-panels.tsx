"use client";

import { Suspense } from "react";
import { AiAnalyst } from "@/components/ai-analyst";
import { ChartEditor } from "@/components/chart-editor";
import { DashboardBuilder } from "@/components/dashboard-builder";
import { DataEditor } from "@/components/data-editor";
import { DatasetOnboarding } from "@/components/dataset-onboarding";
import { ProjectsPage } from "@/components/projects-page";
import { SettingsPage } from "@/components/settings-page";

function PanelLoading() {
  return <main className="content" aria-busy="true"><div className="card" style={{ height: 280 }} /></main>;
}

export function WorkspacePanels({ path }: { path: string }) {
  const pathname = path.split("?")[0];
  const panel = pathname === "/app" ? <DatasetOnboarding />
    : pathname.startsWith("/app/projects") ? <ProjectsPage />
    : pathname.startsWith("/app/data") ? <DataEditor />
    : pathname.startsWith("/app/charts") ? <ChartEditor />
    : pathname.startsWith("/app/dashboards") ? <DashboardBuilder />
    : pathname.startsWith("/app/ai") ? <AiAnalyst />
    : pathname.startsWith("/app/settings") ? <SettingsPage />
    : <DatasetOnboarding />;
  return <Suspense fallback={<PanelLoading />}><div key={path}>{panel}</div></Suspense>;
}
