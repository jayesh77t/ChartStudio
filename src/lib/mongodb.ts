import "server-only";
import { MongoClient, type Db } from "mongodb";

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/chart-studio";
const options = { maxPoolSize: 10, serverSelectionTimeoutMS: 5000 };

type MongoGlobal = typeof globalThis & { chartStudioMongoClient?: MongoClient; chartStudioDb?: Db };
const mongoGlobal = globalThis as MongoGlobal;

export const mongoClient = mongoGlobal.chartStudioMongoClient ?? new MongoClient(uri, options);
if (process.env.NODE_ENV !== "production") mongoGlobal.chartStudioMongoClient = mongoClient;

export function authDatabase(): Db {
  return mongoClient.db(process.env.MONGODB_DB_NAME || "chart_studio");
}

export async function getDatabase(): Promise<Db> {
  if (!process.env.MONGODB_URI) throw new Error("MongoDB is not configured.");
  if (mongoGlobal.chartStudioDb) return mongoGlobal.chartStudioDb;
  await mongoClient.connect();
  const db = mongoClient.db(process.env.MONGODB_DB_NAME || "chart_studio");
  await db.collection("projects").createIndex({ ownerId: 1, updatedAt: -1 });
  await db.collection("datasets").createIndex({ ownerId: 1, projectId: 1 });
  await db.collection("dataset_chunks").createIndex({ ownerId: 1, projectId: 1, version: 1, chunkIndex: 1 }, { unique: true });
  if (process.env.NODE_ENV !== "production") mongoGlobal.chartStudioDb = db;
  return db;
}

