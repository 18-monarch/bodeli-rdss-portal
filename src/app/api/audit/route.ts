import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getPortalAccess, isDivisionAdmin } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return NextResponse.json({ error: "Division Admin access is required." }, { status: 403 });
    const rows = await db()`
      select a.id,a.action,a.entity_type,a.entity_id,a.reason,a.before_data,a.after_data,a.created_at,
        u.name as actor_name,u.email as actor_email
      from audit_logs a join "user" u on u.id=a.actor_user_id
      order by a.created_at desc limit 250
    `;
    return NextResponse.json({ audit: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Audit history could not be loaded." }, { status: 503 });
  }
}
