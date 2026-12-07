import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPortalAccess, isDivisionAdmin } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function denied() {
  return NextResponse.json({ error: "Division Admin access is required." }, { status: 403 });
}

function makeTemporaryPassword() {
  return randomBytes(24).toString("base64url") + "A1!";
}

export async function GET() {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return denied();

    const users = await db()`
      select ua.id,ua.official_email,ua.display_name,ua.role::text as role,
        ua.sdn_id,s.name as sdn_name,ua.is_active,ua.must_change_password,
        ua.created_at,ua.updated_at
      from user_access ua left join sdns s on s.id=ua.sdn_id
      order by ua.role,ua.sdn_id,ua.official_email
    `;
    return NextResponse.json({ users }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Staff access list could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return denied();

    const body = await request.json() as {
      email?: string;
      displayName?: string;
      sdnId?: string;
    };
    const email = String(body.email || "").trim().toLowerCase();
    const name = String(body.displayName || "").trim();
    const sdnId = String(body.sdnId || "");
    const allowedDomains = (process.env.ALLOWED_EMAIL_DOMAINS ?? "gebmail.com")
      .split(",").map((domain) => domain.trim().toLowerCase()).filter(Boolean);
    const parts = email.split("@");

    if (parts.length !== 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !allowedDomains.includes(parts[1]) || !name || !sdnId) {
      return NextResponse.json({
        error: "Enter a valid approved office email, staff name and SDN.",
      }, { status: 400 });
    }

    const sql = db();
    const [sdn] = await sql`
      select id from sdns where id=${sdnId} and is_active limit 1
    `;
    if (!sdn) return NextResponse.json({ error: "Selected SDN is not valid." }, { status: 400 });

    const [existingAccess] = await sql`
      select id,auth_user_id,role::text as role
      from user_access where lower(official_email)=${email} limit 1
    `;
    if (existingAccess?.role === "DIVISION_ADMIN") {
      return NextResponse.json({ error: "Division Admin access cannot be changed here." }, { status: 403 });
    }

    const [existingUser] = await sql`
      select id from "user" where lower(email)=${email} limit 1
    `;
    const temporaryPassword = makeTemporaryPassword();
    let authUserId: string;

    if (existingUser?.id) {
      authUserId = String(existingUser.id);
      const result = await auth.api.setUserPassword({
        body: { userId: authUserId, newPassword: temporaryPassword },
        headers: request.headers,
      });
      if (!result) throw new Error("Credential reset was not confirmed.");
      await sql`
        update "user" set name=${name},role='user',"updatedAt"=now()
        where id=${authUserId}
      `;
    } else {
      const created = await auth.api.createUser({
        body: { email, password: temporaryPassword, name, role: "user" },
        headers: request.headers,
      });
      authUserId = created.user.id;
    }

    const userAccess = await sql.begin(async (tx) => {
      let row;
      if (existingAccess) {
        [row] = await tx`
          update user_access
          set auth_user_id=${authUserId},official_email=${email},
            display_name=${name},role='SDN_STAFF',sdn_id=${sdnId},
            is_active=true,must_change_password=true,
            temporary_password_issued_at=now(),updated_at=now()
          where id=${existingAccess.id}
          returning id,official_email,display_name,role::text as role,
            sdn_id,is_active,must_change_password
        `;
      } else {
        [row] = await tx`
          insert into user_access (
            auth_user_id,official_email,display_name,role,sdn_id,is_active,
            must_change_password,temporary_password_issued_at,invited_by
          )
          values (
            ${authUserId},${email},${name},'SDN_STAFF',${sdnId},true,
            true,now(),${access.userId}
          )
          returning id,official_email,display_name,role::text as role,
            sdn_id,is_active,must_change_password
        `;
      }

      await tx`delete from session where "userId"=${authUserId}`;
      await tx`
        insert into audit_logs (actor_user_id,action,entity_type,entity_id,after_data)
        values (
          ${access.userId},
          ${existingAccess ? "RESET_SDN_CREDENTIAL" : "GRANT_SDN_ACCESS"},
          'USER_ACCESS',${String(row.id)},${JSON.stringify(row)}::jsonb
        )
      `;
      return row;
    });

    return NextResponse.json({
      user: userAccess,
      temporaryPassword,
      mustChangePassword: true,
    }, { status: existingAccess ? 200 : 201 });
  } catch (error) {
    console.error("Staff access grant/reset failed", error);
    return NextResponse.json({
      error: "Staff access or temporary credentials could not be created.",
    }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return denied();

    const body = await request.json() as {
      id?: string;
      isActive?: boolean;
      sdnId?: string;
      displayName?: string;
    };
    const id = String(body.id || "");
    if (!id) return NextResponse.json({ error: "User access ID is required." }, { status: 400 });

    const result = await db().begin(async (tx) => {
      const [old] = await tx`select * from user_access where id=${id}::uuid for update`;
      if (!old) throw new Error("NOT_FOUND");
      if (old.role === "DIVISION_ADMIN") throw new Error("ADMIN_PROTECTED");

      const nextSdn = body.sdnId === undefined ? old.sdn_id : String(body.sdnId);
      if (nextSdn) {
        const [sdn] = await tx`select id from sdns where id=${nextSdn} and is_active limit 1`;
        if (!sdn) throw new Error("INVALID_SDN");
      }

      const nextActive = body.isActive === undefined ? old.is_active : Boolean(body.isActive);
      const nextName = body.displayName === undefined ? old.display_name : String(body.displayName).trim();
      const [updated] = await tx`
        update user_access set sdn_id=${nextSdn},is_active=${nextActive},
          display_name=${nextName},updated_at=now()
        where id=${id}::uuid
        returning id,official_email,display_name,role::text as role,sdn_id,
          is_active,must_change_password
      `;

      if (!nextActive || nextSdn !== old.sdn_id) {
        await tx`delete from session where "userId"=${old.auth_user_id}`;
      }

      await tx`
        insert into audit_logs (actor_user_id,action,entity_type,entity_id,before_data,after_data)
        values (${access.userId},'UPDATE_SDN_ACCESS','USER_ACCESS',${id},
          ${JSON.stringify(old)}::jsonb,${JSON.stringify(updated)}::jsonb)
      `;
      return updated;
    });
    return NextResponse.json({ user: result });
  } catch (error) {
    const message = (error as { message?: string }).message;
    if (message === "NOT_FOUND") return NextResponse.json({ error: "Staff access entry was not found." }, { status: 404 });
    if (message === "ADMIN_PROTECTED") return NextResponse.json({ error: "Division Admin access cannot be changed here." }, { status: 403 });
    if (message === "INVALID_SDN") return NextResponse.json({ error: "Selected SDN is not valid." }, { status: 400 });
    console.error("Staff access update failed", error);
    return NextResponse.json({ error: "Staff access could not be updated." }, { status: 500 });
  }
}
