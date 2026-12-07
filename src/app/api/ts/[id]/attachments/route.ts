import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { getPortalAccess, isDivisionAdmin } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const ALLOWED = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_BYTES = 4_000_000;

async function canAccessTs(tsId: string, access: Awaited<ReturnType<typeof getPortalAccess>>) {
  if (!access) return false;
  const rows = await db()`select sdn_id from ts_records where id=${tsId} and deleted_at is null and status='CONFIRMED' limit 1`;
  if (!rows.length) return false;
  return isDivisionAdmin(access) || rows[0].sdn_id === access.sdnId;
}

export async function GET(_request: Request, context: Ctx) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const { id } = await context.params;
    if (!(await canAccessTs(id, access))) return NextResponse.json({ error: "Record not found." }, { status: 404 });
    const rows = await db()`
      select id,file_name,mime_type,byte_size,sha256,created_at
      from ts_attachments where ts_id=${id} order by created_at desc
    `;
    return NextResponse.json({ attachments: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Attachments could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request, context: Ctx) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const { id } = await context.params;
    if (!(await canAccessTs(id, access))) return NextResponse.json({ error: "Record not found." }, { status: 404 });
    const form = await request.formData();
    const item = form.get("file");
    if (!(item instanceof File)) return NextResponse.json({ error: "Select a PDF, JPG or PNG file." }, { status: 400 });
    if (!ALLOWED.has(item.type)) return NextResponse.json({ error: "Only PDF, JPG and PNG files are accepted." }, { status: 415 });
    if (item.size < 1 || item.size > MAX_BYTES) return NextResponse.json({ error: "File size must be between 1 byte and 4 MB." }, { status: 413 });
    const bytes = Buffer.from(await item.arrayBuffer());
    const digest = createHash("sha256").update(bytes).digest("hex");
    const fileName = item.name.replace(/[\\/\r\n\0]/g, "_").slice(0, 255) || "TS-copy";
    const rows = await db()`
      insert into ts_attachments (ts_id,file_name,mime_type,byte_size,sha256,file_data,uploaded_by)
      values (${id},${fileName},${item.type},${bytes.length},${digest},${bytes},${access.userId})
      returning id,file_name,mime_type,byte_size,sha256,created_at
    `;
    await db()`
      insert into audit_logs (actor_user_id,action,entity_type,entity_id,after_data)
      values (${access.userId},'UPLOAD_TS_ATTACHMENT','TS_ATTACHMENT',${String(rows[0].id)},${JSON.stringify({tsId:id,fileName,byteSize:bytes.length,sha256:digest})}::jsonb)
    `;
    return NextResponse.json({ attachment: rows[0] }, { status: 201 });
  } catch (error) {
    console.error("TS attachment upload failed", error);
    return NextResponse.json({ error: "Attachment could not be stored." }, { status: 500 });
  }
}
