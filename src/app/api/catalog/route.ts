import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getPortalAccess, isDivisionAdmin } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const sql = db();
    const [projects, components, sdns] = await Promise.all([
      sql`select id, name, budget_rupees::text as budget_rupees from projects where is_active order by display_order`,
      sql`select id, project_id, name from project_components where is_active order by project_id, display_order`,
      isDivisionAdmin(access)
        ? sql`select id, name from sdns where is_active order by sort_order`
        : sql`select id, name from sdns where id = ${access.sdnId} and is_active`,
    ]);
    return NextResponse.json({ projects, components, sdns });
  } catch {
    return NextResponse.json({ error: "Catalog could not be loaded." }, { status: 503 });
  }
}
