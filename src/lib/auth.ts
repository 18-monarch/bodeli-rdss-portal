import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { Pool } from "pg";
import nodemailer from "nodemailer";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not configured");
declare global {
  // eslint-disable-next-line no-var
  var __bodeliAuthPool: Pool | undefined;
}
const authPool = (globalThis.__bodeliAuthPool ??= new Pool({
  connectionString, ssl: { rejectUnauthorized: false }, max: 4,
  idleTimeoutMillis: 20_000, connectionTimeoutMillis: 10_000,
  application_name: "bodeli-rdss-auth",
}));
const trustedOrigins = [
  process.env.BETTER_AUTH_URL, process.env.NEXT_PUBLIC_APP_URL, "http://localhost:3000",
].filter((value): value is string => Boolean(value));

export const auth = betterAuth({
  database: authPool,
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins,
  emailAndPassword: { enabled: false },
  plugins: [emailOTP({
    disableSignUp: true,
    expiresIn: 300,
    allowedAttempts: 5,
    async sendVerificationOTP({ email, otp, type }) {
      const normalizedEmail = email.trim().toLowerCase();
      const allowedDomains = (process.env.ALLOWED_EMAIL_DOMAINS ?? "gebmail.com")
        .split(",").map((domain) => domain.trim().toLowerCase()).filter(Boolean);
      const domain = normalizedEmail.split("@")[1] ?? "";
      if (!allowedDomains.includes(domain)) throw new Error("Use your approved MGVCL office email address.");

      const sql = db();
      const access = await sql`
        select id from user_access
        where lower(official_email) = ${normalizedEmail} and is_active = true limit 1
      `;
      if (!access.length) throw new Error("This email has not been granted access to the Bodeli RDSS Portal.");

      const recipientHash = createHash("sha256").update(normalizedEmail).digest("hex");
      const recent = await sql`
        select count(*)::int as sends from otp_send_events
        where recipient_hash = ${recipientHash} and created_at > now() - interval '10 minutes'
      `;
      if ((recent[0]?.sends ?? 0) >= 5) throw new Error("Too many OTP requests. Try again after 10 minutes.");
      await sql`insert into otp_send_events (recipient_hash) values (${recipientHash})`;

      const host = process.env.SMTP_HOST;
      const user = process.env.SMTP_USER;
      const password = process.env.SMTP_PASSWORD;
      const from = process.env.SMTP_FROM;
      if (!host || !user || !password || !from) {
        throw new Error("Office email OTP delivery has not yet been configured by MGVCL IT.");
      }

      const port = Number(process.env.SMTP_PORT || 587);
      const transporter = nodemailer.createTransport({
        host, port, secure: process.env.SMTP_SECURE === "true" || port === 465,
        auth: { user, pass: password }, connectionTimeout: 10_000,
        greetingTimeout: 10_000, socketTimeout: 15_000,
      });
      const purpose = type === "sign-in" ? "sign in" : "verify your email";
      await transporter.sendMail({
        from, to: normalizedEmail, subject: "Your Bodeli RDSS Portal verification code",
        text: `Your OTP to ${purpose} to the Bodeli RDSS Portal is ${otp}. It expires in 5 minutes. Do not share it.`,
        html: `<div style="font-family:Arial,sans-serif;color:#172b4d"><h2>Bodeli RDSS Portal</h2><p>Your one-time verification code is:</p><div style="font-size:30px;font-weight:700;letter-spacing:8px;padding:12px 0">${otp}</div><p>This code expires in 5 minutes. Do not share it with anyone.</p></div>`,
      });
    },
  })],
});
