import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { getAppAccess, isDivisionAdmin } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function denied() {
  return NextResponse.json({ error: "Division Admin access is required." }, { status: 403 });
}

export async function GET() {
  try {
    const access = await getAppAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return denied();
    const users = await db()`
      select ua.id,ua.official_email,ua.display_name,ua.role::text as role,
        ua.sdn_id,s.name as sdn_name,ua.is_active,ua.created_at,ua.updated_at
      from user_access ua left join sdns s on s.id=ua.sdn_id
      order by ua.role,ua.sdn_id,ua.official_email
    `;
    return NextResponse.json({ users }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Staff access list could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await getAppAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return denied();
    const body = await request.json() as { email?: string; displayName?: string; sdnId?: string };
    const email = String(body.email || "").trim().toLowerCase();
    const name = String(body.displayName || "").trim();
    const sdnId = String(body.sdnId || "");
    const allowedDomains = (process.env.ALLOWED_EMAIL_DOMAINS ?? "gebmail.com").split(",").map((d) => d.trim().toLowerCase());
    if (!email.includes("@") || !allowedDomains.includes(email.split("@")[1]) || !name || !sdnId) {
      return NextResponse.json({ error: "Enter a valid approved office email, staff name and SDN." }, { status: 400 });
    }

    const result = await db().begin(async (tx) => {
      const [sdn] = await tx`select id from sdns where id=${sdnId} and is_active limit 1`;
      if (!sdn) throw new Error("INVALID_SDN");
      const [existingUser] = await tx`select id from "user" where lower(email)=${email} limit 1`;
      const authUserId = existingUser?.id ? String(existingUser.id) : randomUUID();
      if (!existingUser) {
        await tx`
          insert into "user" (id,name,email,"emailVerified","createdAt","updatedAt")
          values (${authUserId},${name},${email},false,now(),now())
        `;
      } else {
        await tx`update "user" set name=${name},"updatedAt"=now() where id=${authUserId}`;
      }

      const [existingAccess] = await tx`select id,role::text as role from user_access where lower(official_email)=${email} limit 1`;
      let userAccess;
      if (existingAccess) {
        if (existingAccess.role === "DIVISION_ADMIN") throw new Error("ADMIN_PROTECTED");
        [userAccess] = await tx`
          update user_access set auth_user_id=${authUserId},official_email=${email},
            display_name=${name},role='SDN_STAFF',sdn_id=${sdnId},is_active=true,updated_at=now()
          where id=${existingAccess.id} returning id,official_email,display_name,sdn_id,is_active
        `;
      } else {
        [userAccess] = await tx`
          insert into user_access (auth_user_id,official_email,display_name,role,sdn_id,is_active,invited_by)
          values (${authUserId},${email},${name},'SDN_STAFF',${sdnId},true,${access.userId})
          returning id,official_email,display_name,sdn_id,is_active
        `;
      }
      await tx`
        insert into audit_logs (actor_user_id,action,entity_type,entity_id,after_data)
        values (${access.userId},'GRANT_SDN_ACCESS','USER_ACCESS',${String(userAccess.id)},${JSON.stringify(userAccess)}::jsonb)
      `;
      return userAccess;
    });
    return NextResponse.json({ user: result }, { status: 201 });
  } catch (error) {
    const message = (error as { message?: string }).message;
    if (message === "INVALID_SDN") return NextResponse.json({ error: "Selected SDN is not valid." }, { status: 400 });
    if (message === "ADMIN_PROTECTED") return NextResponse.json({ error: "Division Admin access cannot be changed here." }, { status: 403 });
    console.error("Staff access grant failed", error);
    return NextResponse.json({ error: "Staff access could not be updated." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const access = await getAppAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return denied();
    const body = await request.json() as { id?: string; isActive?: boolean; sdnId?: string; displayName?: string };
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
        returning id,official_email,display_name,role::text as role,sdn_id,is_active
      `;
      await tx`
        insert into audit_logs (actor_user_id,action,entity_type,entity_id,before_data,after_data)
        values (${access.userId},'UPDATE_SDN_ACCESS','USER_ACCESS',${id},${JSON.stringify(old)}::jsonb,${JSON.stringify(updated)}::jsonb)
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
