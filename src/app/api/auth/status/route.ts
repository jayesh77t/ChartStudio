import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    databaseConfigured: Boolean(process.env.MONGODB_URI),
    secretConfigured: Boolean(process.env.BETTER_AUTH_SECRET),
    googleConfigured: Boolean(process.env.MONGODB_URI && process.env.BETTER_AUTH_SECRET && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    emailConfigured: Boolean(process.env.MONGODB_URI && process.env.BETTER_AUTH_SECRET && process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
  }, { headers: { "Cache-Control": "no-store" } });
}

