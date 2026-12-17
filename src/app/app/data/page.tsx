import { DataEditor } from "@/components/data-editor";
import { Suspense } from "react";

export default function DataPage() {
  return <Suspense fallback={<main className="content"><div className="card" style={{ height: 260 }} /></main>}><DataEditor /></Suspense>;
}

