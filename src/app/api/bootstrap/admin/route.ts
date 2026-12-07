import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function tokenMatches(expected: string, supplied: string) {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(supplied, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function originAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const allowed = [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    "http://localhost:3000",
  ].filter(Boolean);
  return allowed.includes(origin);
}

export async function POST(request: Request) {
  try {
    const expectedToken = process.env.BOOTSTRAP_ADMIN_TOKEN;
    if (!expectedToken) {
      return NextResponse.json({ error: "Initial administrator setup is disabled." }, { status: 404 });
    }
    if (!originAllowed(request)) {
      return NextResponse.json({ error: "Request origin is not permitted." }, { status: 403 });
    }

    const body = await request.json() as {
      email?: string;
      token?: string;
      newPassword?: string;
    };
    const email = String(body.email || "").trim().toLowerCase();
    const suppliedToken = String(body.token || "");
    const newPassword = String(body.newPassword || "");
    const adminEmail = String(process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();

    if (!tokenMatches(expectedToken, suppliedToken)) {
      return NextResponse.json({ error: "Setup token is incorrect." }, { status: 403 });
    }
    if (!adminEmail || email !== adminEmail) {
      return NextResponse.json({ error: "This setup is restricted to the configured Division Admin account." }, { status: 403 });
    }
    if (newPassword.length < 14 || newPassword.length > 128) {
      return NextResponse.json({ error: "Choose a password between 14 and 128 characters." }, { status: 400 });
    }

    const passwordHash = await hashPassword(newPassword);
    const sql = db();

    await sql.begin(async (tx) => {
      const [adminAccess] = await tx`
        select ua.auth_user_id,ua.official_email
        from user_access ua
        where lower(ua.official_email)=${adminEmail}
          and ua.role::text='DIVISION_ADMIN'
          and ua.is_active=true
        for update
      `;
      if (!adminAccess) throw new Error("ADMIN_ACCESS_NOT_FOUND");

      const [existingCredential] = await tx`
        select id from account
        where "userId"=${adminAccess.auth_user_id}
          and "providerId"='credential'
        limit 1
      `;
      if (existingCredential) throw new Error("ADMIN_ALREADY_SETUP");

      const [existingUser] = await tx`
        select id from "user" where id=${adminAccess.auth_user_id} limit 1
      `;
      if (!existingUser) throw new Error("AUTH_USER_NOT_FOUND");

      await tx`
        insert into account (
          id,"accountId","providerId","userId",password,"createdAt","updatedAt"
        ) values (
          gen_random_uuid()::text,${adminAccess.auth_user_id},
          'credential',${adminAccess.auth_user_id},${passwordHash},now(),now()
        )
      `;
      await tx`
        update "user" set role='admin',"emailVerified"=true,"updatedAt"=now()
        where id=${adminAccess.auth_user_id}
      `;
      await tx`
        update user_access
        set must_change_password=false,temporary_password_issued_at=null,updated_at=now()
        where auth_user_id=${adminAccess.auth_user_id}
      `;
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = (error as { message?: string }).message;
    if (message === "ADMIN_ALREADY_SETUP") {
      return NextResponse.json({ error: "The Division Admin account has already been set up." }, { status: 409 });
    }
    if (message === "ADMIN_ACCESS_NOT_FOUND" || message === "AUTH_USER_NOT_FOUND") {
      return NextResponse.json({ error: "The configured Division Admin identity is not ready." }, { status: 404 });
    }
    console.error("Initial administrator setup failed", error);
    return NextResponse.json({ error: "Administrator setup could not be completed." }, { status: 500 });
  }
}
