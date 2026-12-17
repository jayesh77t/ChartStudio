"use client";

import { Suspense } from "react";
import { ChartEditor } from "@/components/chart-editor";

export default function ChartsPage() {
  return <Suspense fallback={<main className="content"><div className="card" style={{ height: 300 }} /></main>}><ChartEditor /></Suspense>;
}

