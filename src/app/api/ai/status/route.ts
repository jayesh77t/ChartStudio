import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ configured: Boolean(process.env.GROQ_API_KEY && process.env.GROQ_MODEL) });
}

