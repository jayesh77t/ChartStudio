import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getDatabase } from "@/lib/mongodb";
import type { Document } from "mongodb";

export const runtime = "nodejs";

interface UserSettingsDocument extends Document { _id: string; userId: string; preferences?: { theme?: "light" | "dark"; shareSampleWithAI?: boolean }; updatedAt?: Date; }
interface UserDocument extends Document { _id: string; name: string; }

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in to view profile settings." }, { status: 401 });
  try {
    const db = await getDatabase();
    const settings = await db.collection<UserSettingsDocument>("user_settings").findOne({ _id: session.user.id, userId: session.user.id });
    return NextResponse.json({ name: session.user.name, email: session.user.email, image: session.user.image, preferences: settings?.preferences ?? { theme: "light", shareSampleWithAI: false } });
  } catch {
    return NextResponse.json({ error: "Profile settings are unavailable." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in to update profile settings." }, { status: 401 });
  const parsed = z.object({ name: z.string().trim().min(1).max(80), theme: z.enum(["light", "dark"]), shareSampleWithAI: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Profile settings are invalid." }, { status: 400 });
  try {
    const db = await getDatabase();
    await db.collection<UserDocument>("user").updateOne({ _id: session.user.id }, { $set: { name: parsed.data.name } });
    await db.collection<UserSettingsDocument>("user_settings").updateOne({ _id: session.user.id }, { $set: { userId: session.user.id, preferences: { theme: parsed.data.theme, shareSampleWithAI: parsed.data.shareSampleWithAI }, updatedAt: new Date() } }, { upsert: true });
    return NextResponse.json({ success: true, name: parsed.data.name });
  } catch {
    return NextResponse.json({ error: "Profile settings could not be saved." }, { status: 503 });
  }
}

