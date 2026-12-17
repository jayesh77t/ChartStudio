import { headers } from "next/headers";
import { NextResponse } from "next/server";
import type { Document } from "mongodb";
import { auth } from "@/lib/auth";
import { getDatabase } from "@/lib/mongodb";
import type { ChartSpec, DashboardDefinition, DataRow } from "@/lib/types";
import { projectSaveSchema, validateProjectReferences } from "@/lib/validation/project";
import { CloudDatasetSizeError, deleteCloudDatasetChunks, insertCloudDatasetChunks, prepareCloudDataset, validateRequestSize, type CloudDatasetDocument } from "@/lib/cloud-datasets";
import { MAX_DATASET_ROWS } from "@/lib/limits";

export const runtime = "nodejs";

interface ProjectDocument extends Document { _id: string; ownerId: string; name: string; fileName: string; rowCount: number; chartCount: number; dashboardCount: number; selectedDashboardId: string; createdAt: Date; updatedAt: Date; }
interface StoredChart extends Document { ownerId: string; projectId: string; config: ChartSpec; }
interface StoredDashboard extends Document { ownerId: string; projectId: string; config: DashboardDefinition; }

function storedDashboards(payload: { dashboards?: DashboardDefinition[]; widgets?: DashboardDefinition["widgets"]; selectedDashboardId?: string; name: string }): DashboardDefinition[] {
  if (payload.dashboards?.length) return payload.dashboards;
  return [{ id: payload.selectedDashboardId ?? "main-dashboard", name: payload.name, widgets: payload.widgets ?? [] }];
}

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in to view saved projects." }, { status: 401 });
  try {
    const db = await getDatabase();
    const projects = await db.collection<ProjectDocument>("projects").find({ ownerId: session.user.id }).sort({ updatedAt: -1 }).limit(100).project({ name: 1, fileName: 1, rowCount: 1, chartCount: 1, dashboardCount: 1, createdAt: 1, updatedAt: 1 }).toArray();
    return NextResponse.json({ projects: projects.map((item) => ({ ...item, id: item._id })) });
  } catch {
    return NextResponse.json({ error: "Project storage is unavailable. Check the MongoDB configuration." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in to save projects to the cloud." }, { status: 401 });
  if (!validateRequestSize(request.headers.get("content-length"))) return NextResponse.json({ error: "The cloud save request is too large. Cloud datasets are limited to 100 MB." }, { status: 413 });
  const parsed = projectSaveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The project payload is invalid or too large." }, { status: 400 });
  const { name, rows, fileName, charts } = parsed.data;
  if (rows.length > MAX_DATASET_ROWS) return NextResponse.json({ error: `Datasets can contain up to ${MAX_DATASET_ROWS.toLocaleString()} rows.` }, { status: 413 });
  const projectId = crypto.randomUUID();
  let prepared: ReturnType<typeof prepareCloudDataset>;
  try { prepared = prepareCloudDataset(session.user.id, projectId, fileName ?? "Imported dataset", rows as DataRow[]); }
  catch (error) {
    if (error instanceof CloudDatasetSizeError) return NextResponse.json({ error: error.message }, { status: 413 });
    return NextResponse.json({ error: "The dataset could not be prepared for cloud storage." }, { status: 400 });
  }
  const dashboards = storedDashboards(parsed.data);
  if (parsed.data.selectedDashboardId && !dashboards.some((item) => item.id === parsed.data.selectedDashboardId)) return NextResponse.json({ error: "The selected dashboard is not in this project." }, { status: 400 });
  const selectedDashboardId = parsed.data.selectedDashboardId ?? dashboards[0]?.id ?? "main-dashboard";
  const referenceError = validateProjectReferences(rows as DataRow[], charts as ChartSpec[], dashboards as DashboardDefinition[]);
  if (referenceError) return NextResponse.json({ error: referenceError }, { status: 400 });
  let db: Awaited<ReturnType<typeof getDatabase>> | undefined;
  try {
    db = await getDatabase();
    const now = new Date();
    await insertCloudDatasetChunks(db, prepared.chunks);
    await db.collection<CloudDatasetDocument>("datasets").insertOne(prepared.dataset);
    await db.collection<ProjectDocument>("projects").insertOne({ _id: projectId, ownerId: session.user.id, name, fileName: fileName ?? "Imported dataset", rowCount: rows.length, chartCount: charts.length, dashboardCount: dashboards.length, selectedDashboardId, createdAt: now, updatedAt: now });
    if (charts.length) await db.collection<StoredChart>("charts").insertMany(charts.map((config) => ({ ownerId: session.user.id, projectId, config: config as ChartSpec })));
    if (dashboards.length) await db.collection<StoredDashboard>("dashboards").insertMany(dashboards.map((config) => ({ ownerId: session.user.id, projectId, config: config as DashboardDefinition })));
    return NextResponse.json({ id: projectId, name, createdAt: now }, { status: 201 });
  } catch {
    if (db) {
      await Promise.allSettled([
        db.collection<ProjectDocument>("projects").deleteOne({ _id: projectId, ownerId: session.user.id }),
        db.collection<CloudDatasetDocument>("datasets").deleteOne({ _id: projectId, ownerId: session.user.id }),
        db.collection("charts").deleteMany({ ownerId: session.user.id, projectId }),
        db.collection("dashboards").deleteMany({ ownerId: session.user.id, projectId }),
        deleteCloudDatasetChunks(db, session.user.id, projectId),
      ]);
    }
    return NextResponse.json({ error: "Project could not be saved. Check the MongoDB configuration." }, { status: 503 });
  }
}

