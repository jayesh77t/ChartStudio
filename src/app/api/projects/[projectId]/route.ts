import { headers } from "next/headers";
import { NextResponse } from "next/server";
import type { Document } from "mongodb";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getDatabase } from "@/lib/mongodb";
import type { ChartSpec, DashboardDefinition, DataRow } from "@/lib/types";
import { projectPatchSchema, validateProjectReferences } from "@/lib/validation/project";
import { CloudDatasetSizeError, deleteCloudDatasetChunks, insertCloudDatasetChunks, prepareCloudDataset, readCloudDatasetRows, validateRequestSize, type CloudDatasetDocument } from "@/lib/cloud-datasets";
import { MAX_DATASET_ROWS } from "@/lib/limits";

export const runtime = "nodejs";
const projectIdSchema = z.string().uuid();

interface ProjectDocument extends Document { _id: string; ownerId: string; name: string; fileName: string; rowCount: number; chartCount: number; dashboardCount: number; selectedDashboardId: string; createdAt: Date; updatedAt: Date; }
interface StoredChart extends Document { ownerId: string; projectId: string; config: ChartSpec; }
interface StoredDashboard extends Document { ownerId: string; projectId: string; config: DashboardDefinition; }

function resolveDashboards(payload: { dashboards?: DashboardDefinition[]; widgets?: DashboardDefinition["widgets"]; selectedDashboardId?: string; name?: string }, current: ProjectDocument): DashboardDefinition[] | undefined {
  if (payload.dashboards) return payload.dashboards;
  if (payload.widgets) {
    const currentDashboards = payload.dashboards ?? [];
    if (currentDashboards.length) return currentDashboards;
    return [{ id: payload.selectedDashboardId ?? current.selectedDashboardId, name: payload.name ?? current.name, widgets: payload.widgets }];
  }
  return undefined;
}

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in to open cloud projects." }, { status: 401 });
  const { projectId } = await context.params;
  if (!projectIdSchema.safeParse(projectId).success) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  try {
    const db = await getDatabase();
    const ownerFilter = { _id: projectId, ownerId: session.user.id };
    const project = await db.collection<ProjectDocument>("projects").findOne(ownerFilter);
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const [dataset, chartDocs, dashboardDocs] = await Promise.all([
      db.collection<CloudDatasetDocument>("datasets").findOne(ownerFilter),
      db.collection<StoredChart>("charts").find({ ownerId: session.user.id, projectId }).toArray(),
      db.collection<StoredDashboard>("dashboards").find({ ownerId: session.user.id, projectId }).toArray(),
    ]);
    const charts = chartDocs.map((item) => item.config);
    const dashboards = dashboardDocs.map((item) => item.config);
    const selected = dashboards.find((item) => item.id === project.selectedDashboardId) ?? dashboards[0];
    const rows = dataset ? await readCloudDatasetRows(db, dataset) : [];
    return NextResponse.json({ project: { ...project, id: project._id, charts, dashboards, widgets: selected?.widgets ?? [] }, dataset: dataset ? { fileName: dataset.fileName, rows } : null });
  } catch {
    return NextResponse.json({ error: "Project storage is unavailable." }, { status: 503 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in to update cloud projects." }, { status: 401 });
  const { projectId } = await context.params;
  if (!projectIdSchema.safeParse(projectId).success) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  if (!validateRequestSize(request.headers.get("content-length"))) return NextResponse.json({ error: "The cloud save request is too large. Cloud datasets are limited to 100 MB." }, { status: 413 });
  const parsed = projectPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The project update is invalid." }, { status: 400 });
  if (parsed.data.rows && parsed.data.rows.length > MAX_DATASET_ROWS) return NextResponse.json({ error: `Datasets can contain up to ${MAX_DATASET_ROWS.toLocaleString()} rows.` }, { status: 413 });
  let dbForCleanup: Awaited<ReturnType<typeof getDatabase>> | undefined;
  let stagedVersion = "";
  let datasetCommitted = false;
  try {
    const db = await getDatabase();
    dbForCleanup = db;
    const ownerFilter = { _id: projectId, ownerId: session.user.id };
    const projectCollection = db.collection<ProjectDocument>("projects");
    const current = await projectCollection.findOne(ownerFilter);
    if (!current) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const [currentDataset, currentChartDocs, currentDashboardDocs] = await Promise.all([
      db.collection<CloudDatasetDocument>("datasets").findOne(ownerFilter),
      db.collection<StoredChart>("charts").find({ ownerId: session.user.id, projectId }).toArray(),
      db.collection<StoredDashboard>("dashboards").find({ ownerId: session.user.id, projectId }).toArray(),
    ]);
    const previousRows = currentDataset ? await readCloudDatasetRows(db, currentDataset) : [];
    const dashboards = resolveDashboards(parsed.data, current);
    const selectedDashboardId = parsed.data.selectedDashboardId ?? (dashboards?.some((item) => item.id === current.selectedDashboardId) ? current.selectedDashboardId : dashboards?.[0]?.id) ?? current.selectedDashboardId;
    const nextRows = (parsed.data.rows ?? previousRows) as DataRow[];
    const nextCharts = (parsed.data.charts ?? currentChartDocs.map((item) => item.config)) as ChartSpec[];
    const nextDashboards = dashboards ?? currentDashboardDocs.map((item) => item.config);
    if (dashboards && !dashboards.some((item) => item.id === selectedDashboardId)) return NextResponse.json({ error: "The selected dashboard is not in this project." }, { status: 400 });
    const referenceError = validateProjectReferences(nextRows, nextCharts, nextDashboards);
    if (referenceError) return NextResponse.json({ error: referenceError }, { status: 400 });
    const previousVersion = currentDataset?.chunkVersion;
    let prepared: ReturnType<typeof prepareCloudDataset> | null = null;
    if (parsed.data.rows) {
      try { prepared = prepareCloudDataset(session.user.id, projectId, parsed.data.fileName ?? currentDataset?.fileName ?? current.fileName, parsed.data.rows as DataRow[]); }
      catch (error) {
        if (error instanceof CloudDatasetSizeError) return NextResponse.json({ error: error.message }, { status: 413 });
        throw error;
      }
    }
    if (prepared) {
      stagedVersion = prepared.version;
      await insertCloudDatasetChunks(db, prepared.chunks);
    }
    const updates: Partial<ProjectDocument> = {
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.fileName ? { fileName: parsed.data.fileName } : {}),
      ...(parsed.data.rows ? { rowCount: parsed.data.rows.length } : {}),
      ...(parsed.data.charts ? { chartCount: parsed.data.charts.length } : {}),
      ...(dashboards ? { dashboardCount: dashboards.length, selectedDashboardId } : {}),
      updatedAt: new Date(),
    };
    await projectCollection.updateOne(ownerFilter, { $set: updates });
    if (parsed.data.charts) {
      const collection = db.collection<StoredChart>("charts");
      await collection.deleteMany({ ownerId: session.user.id, projectId });
      if (parsed.data.charts.length) await collection.insertMany(parsed.data.charts.map((config) => ({ ownerId: session.user.id, projectId, config: config as ChartSpec })));
    }
    if (dashboards) {
      const collection = db.collection<StoredDashboard>("dashboards");
      await collection.deleteMany({ ownerId: session.user.id, projectId });
      if (dashboards.length) await collection.insertMany(dashboards.map((config) => ({ ownerId: session.user.id, projectId, config })));
    }
    if (prepared) {
      const { _id: _datasetId, ...datasetMetadata } = prepared.dataset;
      await db.collection<CloudDatasetDocument>("datasets").updateOne(ownerFilter, { $set: datasetMetadata, $unset: { rows: "" } }, { upsert: true });
      datasetCommitted = true;
      if (previousVersion && previousVersion !== prepared.version) await deleteCloudDatasetChunks(db, session.user.id, projectId, previousVersion).catch(() => undefined);
    }
    return NextResponse.json({ success: true, id: projectId });
  } catch {
    if (dbForCleanup && stagedVersion && !datasetCommitted) await deleteCloudDatasetChunks(dbForCleanup, session.user.id, projectId, stagedVersion).catch(() => undefined);
    return NextResponse.json({ error: "Project storage is unavailable." }, { status: 503 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in to delete cloud projects." }, { status: 401 });
  const { projectId } = await context.params;
  if (!projectIdSchema.safeParse(projectId).success) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  try {
    const db = await getDatabase();
    const ownerFilter = { _id: projectId, ownerId: session.user.id };
    const result = await db.collection<ProjectDocument>("projects").deleteOne(ownerFilter);
    if (!result.deletedCount) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    await Promise.all([
      db.collection<CloudDatasetDocument>("datasets").deleteOne(ownerFilter),
      deleteCloudDatasetChunks(db, session.user.id, projectId),
      db.collection<StoredChart>("charts").deleteMany({ ownerId: session.user.id, projectId }),
      db.collection<StoredDashboard>("dashboards").deleteMany({ ownerId: session.user.id, projectId }),
    ]);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Project storage is unavailable." }, { status: 503 });
  }
}

