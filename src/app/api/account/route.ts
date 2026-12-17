import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function DELETE() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in before deleting your account." }, { status: 401 });
  try {
    const db = await getDatabase();
    const owner = { ownerId: session.user.id };
    await db.collection("projects").deleteMany(owner);
    await db.collection("datasets").deleteMany(owner);
    await db.collection("dataset_chunks").deleteMany(owner);
    await db.collection("charts").deleteMany(owner);
    await db.collection("dashboards").deleteMany(owner);
    await db.collection("ai_conversations").deleteMany(owner);
    await db.collection("user_settings").deleteMany({ userId: session.user.id });
    await db.collection("session").deleteMany({ userId: session.user.id });
    await db.collection("account").deleteMany({ userId: session.user.id });
    await db.collection("verification").deleteMany({ identifier: session.user.email });
    await db.collection<{ _id: string }>("user").deleteOne({ _id: session.user.id });
    const response = NextResponse.json({ success: true });
    response.cookies.set("better-auth.session_token", "", { path: "/", maxAge: 0 });
    response.cookies.set("__Secure-better-auth.session_token", "", { path: "/", maxAge: 0, secure: true });
    return response;
  } catch {
    return NextResponse.json({ error: "Your account could not be deleted. Contact support before retrying." }, { status: 503 });
  }
}

