import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not configured");

declare global {
  // eslint-disable-next-line no-var
  var __bodeliAuthPool: Pool | undefined;
}

const authPool = (globalThis.__bodeliAuthPool ??= new Pool({
  connectionString,
  ssl: { rejectUnauthorized: true },
  max: 4,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 10_000,
  application_name: "bodeli-rdss-auth",
}));

const deploymentUrl = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined;
const authBaseUrl = deploymentUrl ?? process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL;
const trustedOrigins = [
  authBaseUrl,
  process.env.BETTER_AUTH_URL,
  process.env.NEXT_PUBLIC_APP_URL,
  "http://localhost:3000",
].filter((value): value is string => Boolean(value));

export const auth = betterAuth({
  database: authPool,
  baseURL: authBaseUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: false,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
  },
  plugins: [admin({ defaultRole: "user", adminRoles: ["admin"] })],
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 2 },
      "/admin/create-user": { window: 60, max: 10 },
      "/admin/set-user-password": { window: 60, max: 10 },
    },
  },
});
