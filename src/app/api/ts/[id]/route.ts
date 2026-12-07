import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getPortalAccess, isDivisionAdmin } from "@/lib/access";
import { normalizeMaterial, upperCapacity, MATERIAL_CATEGORIES, type MaterialInput } from "@/lib/materials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
type WorkInput = { type: "FEEDER" | "WORK_LINE"; name: string; remarks?: string };

export async function GET(_request: Request, context: Ctx) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const { id } = await context.params;
    const sql = db();
    const rows = await sql`
      select t.id,t.sdn_id,s.name as sdn_name,t.ts_number,t.ts_date,
        t.amount_rupees::text as amount_rupees,t.project_id,p.name as project_name,
        t.tc_capacity_text,t.tc_capacity_upper_kva::text as tc_capacity_upper_kva,
        t.notes,t.confirmed_at,t.created_at
      from ts_records t join sdns s on s.id=t.sdn_id join projects p on p.id=t.project_id
      where t.id=${id} and t.status='CONFIRMED' and t.deleted_at is null
        and (${isDivisionAdmin(access)} or t.sdn_id=${access.sdnId})
      limit 1
    `;
    if (!rows.length) return NextResponse.json({ error: "Record not found." }, { status: 404 });
    const record = rows[0];
    const [workLines, materials, components] = await Promise.all([
      sql`select id,type::text,name,remarks from ts_work_lines where ts_id=${id} order by created_at`,
      sql`select id,category::text,specification,quantity::text,unit,input_quantity::text,input_unit from ts_material_entries where ts_id=${id} order by created_at`,
      sql`select c.id,c.name,c.project_id from ts_component_links l join project_components c on c.id=l.component_id where l.ts_id=${id} order by c.display_order`,
    ]);
    return NextResponse.json({ record: { ...record, workLines, materials, components } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("TS detail read failed", error);
    return NextResponse.json({ error: "Record could not be loaded." }, { status: 503 });
  }
}

export async function PATCH(request: Request, context: Ctx) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return NextResponse.json({ error: "Division Admin access is required." }, { status: 403 });
    const { id } = await context.params;
    const body = await request.json() as Record<string, unknown>;
    const reason = String(body.reason || "").trim();
    if (reason.length < 5) return NextResponse.json({ error: "Enter a correction reason (at least 5 characters)." }, { status: 400 });
    const sql = db();

    const updated = await sql.begin(async (tx) => {
      const [old] = await tx`select * from ts_records where id=${id} and status='CONFIRMED' and deleted_at is null for update`;
      if (!old) throw new Error("NOT_FOUND");

      const sdnId = String(body.sdnId ?? old.sdn_id);
      const projectId = String(body.projectId ?? old.project_id);
      const tsNumber = String(body.tsNumber ?? old.ts_number).trim();
      const normalized = tsNumber.toUpperCase().replace(/\s+/g, "");
      const tsDate = String(body.tsDate ?? String(old.ts_date).slice(0, 10));
      const amount = body.amountRupees === undefined ? Number(old.amount_rupees) : Number(body.amountRupees);
      const capacity = String(body.tcCapacityText ?? old.tc_capacity_text ?? "").trim();
      const notes = String(body.notes ?? old.notes ?? "").trim() || null;
      if (!tsNumber || !/^\d{4}-\d{2}-\d{2}$/.test(tsDate) || !Number.isFinite(amount) || amount < 0) {
        throw new Error("INVALID_FIELDS");
      }
      const [validSdn] = await tx`select id from sdns where id=${sdnId} and is_active limit 1`;
      const [validProject] = await tx`select id from projects where id=${projectId} and is_active limit 1`;
      if (!validSdn || !validProject) throw new Error("INVALID_LOOKUP");

      await tx`
        update ts_records set sdn_id=${sdnId}, project_id=${projectId}, ts_number=${tsNumber},
          ts_number_normalized=${normalized}, ts_date=${tsDate}::date, amount_rupees=${amount},
          tc_capacity_text=${capacity || null}, tc_capacity_upper_kva=${upperCapacity(capacity)},
          notes=${notes}, updated_at=now()
        where id=${id}
      `;

      if (Array.isArray(body.componentIds)) {
        const componentIds = [...new Set(body.componentIds.map(String))];
        await tx`delete from ts_component_links where ts_id=${id}`;
        for (const componentId of componentIds) {
          const [component] = await tx`select id from project_components where id=${componentId} and project_id=${projectId} and is_active limit 1`;
          if (!component) throw new Error("INVALID_COMPONENT");
          await tx`insert into ts_component_links (ts_id,component_id) values (${id},${componentId})`;
        }
      }

      if (Array.isArray(body.workLines)) {
        await tx`delete from ts_work_lines where ts_id=${id}`;
        for (const raw of (body.workLines as WorkInput[]).slice(0, 50)) {
          const name = String(raw.name || "").trim();
          if (!name) continue;
          const type = raw.type === "FEEDER" ? "FEEDER" : "WORK_LINE";
          await tx`insert into ts_work_lines (ts_id,type,name,remarks) values (${id},${type},${name},${String(raw.remarks || "").trim() || null})`;
        }
      }

      if (Array.isArray(body.materials)) {
        await tx`delete from ts_material_entries where ts_id=${id}`;
        for (const raw of (body.materials as MaterialInput[]).slice(0, 100)) {
          if (!MATERIAL_CATEGORIES.includes(raw.category)) throw new Error("INVALID_MATERIAL");
          const material = normalizeMaterial(raw);
          if (!material.specification) throw new Error("INVALID_MATERIAL");
          await tx`
            insert into ts_material_entries (ts_id,category,specification,quantity,unit,input_quantity,input_unit)
            values (${id},${material.category},${material.specification},${material.quantity},${material.unit},${material.inputQuantity},${material.inputUnit})
          `;
        }
      }

      const [after] = await tx`select * from ts_records where id=${id}`;
      await tx`
        insert into audit_logs (actor_user_id,action,entity_type,entity_id,reason,before_data,after_data)
        values (${access.userId},'EDIT_TS','TS_RECORD',${id},${reason},${JSON.stringify(old)}::jsonb,${JSON.stringify(after)}::jsonb)
      `;
      return after;
    });
    return NextResponse.json({ record: updated });
  } catch (error) {
    const err = error as { code?: string; message?: string };
    if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Record not found." }, { status: 404 });
    if (err.message === "INVALID_FIELDS") return NextResponse.json({ error: "Check the TS number, date and amount." }, { status: 400 });
    if (err.message === "INVALID_LOOKUP") return NextResponse.json({ error: "Selected SDN or project is invalid." }, { status: 400 });
    if (err.message === "INVALID_COMPONENT") return NextResponse.json({ error: "A selected component does not belong to this project." }, { status: 400 });
    if (err.message === "INVALID_MATERIAL") return NextResponse.json({ error: "Check the material quantities and specifications." }, { status: 400 });
    if (err.code === "23505") return NextResponse.json({ error: "This TS number already exists for the selected SDN." }, { status: 409 });
    console.error("TS admin edit failed", error);
    return NextResponse.json({ error: "Correction could not be saved." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: Ctx) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!isDivisionAdmin(access)) return NextResponse.json({ error: "Division Admin access is required." }, { status: 403 });
    const { id } = await context.params;
    const body = await request.json() as { reason?: string };
    const reason = String(body.reason || "").trim();
    if (reason.length < 5) return NextResponse.json({ error: "Enter a deletion reason (at least 5 characters)." }, { status: 400 });
    const sql = db();
    const result = await sql.begin(async (tx) => {
      const [old] = await tx`select * from ts_records where id=${id} and status='CONFIRMED' and deleted_at is null for update`;
      if (!old) throw new Error("NOT_FOUND");
      const [after] = await tx`
        update ts_records set status='DELETED', deleted_at=now(), deleted_by=${access.userId},
          deletion_reason=${reason}, updated_at=now()
        where id=${id} returning *
      `;
      await tx`
        insert into audit_logs (actor_user_id,action,entity_type,entity_id,reason,before_data,after_data)
        values (${access.userId},'DELETE_TS','TS_RECORD',${id},${reason},${JSON.stringify(old)}::jsonb,${JSON.stringify(after)}::jsonb)
      `;
      return after;
    });
    return NextResponse.json({ deleted: true, recordId: result.id });
  } catch (error) {
    if ((error as { message?: string }).message === "NOT_FOUND") return NextResponse.json({ error: "Record not found." }, { status: 404 });
    console.error("TS soft delete failed", error);
    return NextResponse.json({ error: "Record could not be deleted." }, { status: 500 });
  }
}
