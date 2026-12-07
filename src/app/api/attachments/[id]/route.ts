import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getPortalAccess, isDivisionAdmin } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Ctx) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const { id } = await context.params;
    const rows = await db()`
      select a.file_name,a.mime_type,a.file_data,t.sdn_id
      from ts_attachments a join ts_records t on t.id=a.ts_id
      where a.id=${id} and t.status='CONFIRMED' and t.deleted_at is null limit 1
    `;
    if (!rows.length || (!isDivisionAdmin(access) && rows[0].sdn_id !== access.sdnId)) {
      return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    }
    const bytes = Buffer.from(rows[0].file_data as Buffer);
    const safeName = String(rows[0].file_name).replace(/["\r\n]/g, "_");
    return new Response(bytes, {
      headers: {
        "Content-Type": String(rows[0].mime_type),
        "Content-Length": String(bytes.length),
        "Content-Disposition": "inline; filename=\"" + safeName + "\"",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Attachment could not be downloaded." }, { status: 503 });
  }
}
