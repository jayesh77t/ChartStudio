import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { emailOTP } from "better-auth/plugins";
import { Resend } from "resend";
import { randomBytes } from "node:crypto";
import { authDatabase, mongoClient } from "./mongodb";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const databaseConfigured = Boolean(process.env.MONGODB_URI);
const authConfigured = Boolean(databaseConfigured && process.env.BETTER_AUTH_SECRET);
const authSecret = process.env.BETTER_AUTH_SECRET || (process.env.NODE_ENV === "production" ? randomBytes(32).toString("base64url") : "local-development-secret-change-before-deployment-12345");
const googleReady = Boolean(authConfigured && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const database = databaseConfigured
  ? process.env.MONGODB_URI?.startsWith("mongodb+srv://")
    ? mongodbAdapter(authDatabase(), { client: mongoClient })
    : mongodbAdapter(authDatabase())
  : undefined;

export const auth = betterAuth({
  appName: "Chart Studio",
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  secret: authSecret,
  ...(database ? { database } : {}),
  emailAndPassword: { enabled: false },
  ...(googleReady ? {
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        scope: ["openid", "email", "profile"],
      },
    },
  } : {}),
  plugins: authConfigured ? [emailOTP({
    otpLength: 6,
    expiresIn: 300,
    allowedAttempts: 5,
    storeOTP: "hashed",
    async sendVerificationOTP({ email, otp, type }) {
      if (!resend || !process.env.EMAIL_FROM) throw new Error("Email delivery is not configured.");
      const purpose = type === "sign-in" ? "sign in to Chart Studio" : type === "email-verification" ? "verify your email" : "reset your password";
      const result = await resend.emails.send({
        from: process.env.EMAIL_FROM,
        to: email,
        subject: "Your Chart Studio verification code",
        text: `Use ${otp} to ${purpose}. This code expires in five minutes. If you did not request it, you can ignore this email.`,
        html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:28px;color:#24283a"><h1 style="font-size:21px">Your sign-in code</h1><p>Use this code to ${purpose}.</p><p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#6657dc">${otp}</p><p style="color:#737b8f">It expires in five minutes. If you did not request it, you can ignore this email.</p></div>`,
      });
      if (result.error) throw new Error("Could not send the verification email.");
    },
  })] : [],
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: {
      "/email-otp/send-verification-otp": { window: 60, max: 3 },
      "/sign-in/email-otp": { window: 60, max: 8 },
    },
  },
  advanced: { database: { joins: true } },
});

