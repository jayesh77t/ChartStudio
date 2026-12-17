import type { Db, Document } from "mongodb";
import { chunkDatasetRows } from "./dataset-size";
import { MAX_CLOUD_CHUNK_BYTES, MAX_CLOUD_DATASET_BYTES } from "./limits";
import { summarizeDataset } from "./kpi";
import type { DataRow, DatasetSummary } from "./types";

export interface CloudDatasetDocument extends Document {
  _id: string;
  ownerId: string;
  projectId: string;
  fileName: string;
  rowCount: number;
  dataBytes: number;
  chunkCount: number;
  chunkVersion: string;
  rows?: DataRow[];
  summary: DatasetSummary;
  createdAt: Date;
  updatedAt?: Date;
}

export interface DatasetChunkDocument extends Document {
  _id: string;
  ownerId: string;
  projectId: string;
  version: string;
  chunkIndex: number;
  rows: DataRow[];
  createdAt: Date;
}

export class CloudDatasetSizeError extends Error {
  constructor(message = "Cloud datasets are limited to 100 MB.") {
    super(message);
    this.name = "CloudDatasetSizeError";
  }
}

export function prepareCloudDataset(ownerId: string, projectId: string, fileName: string, rows: DataRow[]) {
  let packed: ReturnType<typeof chunkDatasetRows>;
  try {
    packed = chunkDatasetRows(rows, MAX_CLOUD_CHUNK_BYTES);
  } catch (error) {
    throw new CloudDatasetSizeError(error instanceof Error ? error.message : undefined);
  }
  if (packed.byteSize > MAX_CLOUD_DATASET_BYTES) throw new CloudDatasetSizeError();
  const now = new Date();
  const version = crypto.randomUUID();
  const dataset: CloudDatasetDocument = {
    _id: projectId,
    ownerId,
    projectId,
    fileName,
    rowCount: rows.length,
    dataBytes: packed.byteSize,
    chunkCount: packed.chunks.length,
    chunkVersion: version,
    summary: summarizeDataset(rows, 0),
    createdAt: now,
    updatedAt: now,
  };
  const chunks: DatasetChunkDocument[] = packed.chunks.map((items, chunkIndex) => ({ _id: `${projectId}:${version}:${chunkIndex}`, ownerId, projectId, version, chunkIndex, rows: items, createdAt: now }));
  return { dataset, chunks, version, byteSize: packed.byteSize };
}

export async function readCloudDatasetRows(db: Db, dataset: CloudDatasetDocument): Promise<DataRow[]> {
  if (Array.isArray(dataset.rows)) return dataset.rows; // Read datasets saved before chunked storage.
  if (!dataset.chunkVersion || !dataset.chunkCount) return [];
  const chunks = await db.collection<DatasetChunkDocument>("dataset_chunks")
    .find({ ownerId: dataset.ownerId, projectId: dataset.projectId, version: dataset.chunkVersion })
    .sort({ chunkIndex: 1 })
    .toArray();
  if (chunks.length !== dataset.chunkCount) throw new Error("The cloud dataset is incomplete.");
  const rows = chunks.flatMap((chunk) => chunk.rows);
  if (rows.length !== dataset.rowCount) throw new Error("The cloud dataset is incomplete.");
  return rows;
}

export async function deleteCloudDatasetChunks(db: Db, ownerId: string, projectId: string, version?: string) {
  await db.collection<DatasetChunkDocument>("dataset_chunks").deleteMany({ ownerId, projectId, ...(version ? { version } : {}) });
}

export async function insertCloudDatasetChunks(db: Db, chunks: DatasetChunkDocument[]) {
  if (chunks.length) await db.collection<DatasetChunkDocument>("dataset_chunks").insertMany(chunks, { ordered: true });
}

export function validateRequestSize(contentLength: string | null): boolean {
  if (contentLength === null) return true;
  const length = Number(contentLength);
  return Number.isFinite(length) && length >= 0 && length <= MAX_CLOUD_DATASET_BYTES + 10 * 1024 * 1024;
}
