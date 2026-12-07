import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getPortalAccess, isDivisionAdmin } from "@/lib/access";
import { getDateRange } from "@/lib/date-range";
import { MATERIAL_CATEGORIES, normalizeMaterial, upperCapacity, type MaterialInput } from "@/lib/materials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WorkInput = { type: "FEEDER" | "WORK_LINE"; name: string; remarks?: string };
type Body = {
  sdnId?: string;
  tsNumber: string;
  tsDate: string;
  amountRupees: number;
  projectId: string;
  componentIds: string[];
  tcCapacityText?: string;
  notes?: string;
  workLines: WorkInput[];
  materials: MaterialInput[];
};

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  try {
    const access = await getPortalAccess();
    if (!access) return bad("Unauthenticated", 401);
    const url = new URL(request.url);
    const range = getDateRange(url);
    const sql = db();
    const limit = Math.max(1, Math.min(500, Number(url.searchParams.get("limit")) || 200));
    const search = (url.searchParams.get("search") || "").trim();
    const searchFilter = search ? sql`and (t.ts_number ilike ${"%" + search + "%"} or s.name ilike ${"%" + search + "%"})` : sql``;
    const dateFilter = range.start && range.end ? sql`and t.confirmed_at >= ${range.start} and t.confirmed_at < ${range.end}` : sql``;
    const sdnFilter = !isDivisionAdmin(access)
      ? sql`and t.sdn_id = ${access.sdnId}`
      : (url.searchParams.get("sdnId") ? sql`and t.sdn_id = ${url.searchParams.get("sdnId")}` : sql``);
    const records = await sql`
      select t.id, t.sdn_id, s.name as sdn_name, t.ts_number, t.ts_date,
        t.amount_rupees::text as amount_rupees, t.project_id, p.name as project_name,
        t.tc_capacity_text, t.tc_capacity_upper_kva::text as tc_capacity_upper_kva,
        t.notes, t.confirmed_at, t.created_at,
        coalesce((select json_agg(json_build_object('id',wl.id,'type',wl.type,'name',wl.name,'remarks',wl.remarks) order by wl.created_at)
          from ts_work_lines wl where wl.ts_id=t.id), '[]'::json) as work_lines,
        coalesce((select json_agg(json_build_object('id',m.id,'category',m.category,'specification',m.specification,
          'quantity',m.quantity::text,'unit',m.unit,'input_quantity',m.input_quantity::text,'input_unit',m.input_unit)
          order by m.created_at) from ts_material_entries m where m.ts_id=t.id), '[]'::json) as materials,
        coalesce((select json_agg(json_build_object('id',c.id,'name',c.name,'project_id',c.project_id)
          order by c.display_order) from ts_component_links l join project_components c on c.id=l.component_id
          where l.ts_id=t.id), '[]'::json) as components
      from ts_records t
      join sdns s on s.id=t.sdn_id
      join projects p on p.id=t.project_id
      where t.status='CONFIRMED' and t.deleted_at is null
        ${sdnFilter} ${dateFilter} ${searchFilter}
      order by t.confirmed_at desc
      limit ${limit}
    `;
    return NextResponse.json({ records, range: { period: range.period, label: range.label } }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Bodeli TS list failed", error);
    return bad("TS register could not be loaded.", 503);
  }
}

export async function POST(request: Request) {
  try {
    const access = await getPortalAccess();
    if (!access) return bad("Unauthenticated", 401);
    const body = await request.json() as Body;
    const sdnId = isDivisionAdmin(access) ? body.sdnId : access.sdnId;
    if (!sdnId) return bad("Select an SDN.");
    const tsNumber = String(body.tsNumber || "").trim();
    const normalized = tsNumber.toUpperCase().replace(/\s+/g, "");
    const tsDate = String(body.tsDate || "");
    const amount = Number(body.amountRupees);
    const projectId = String(body.projectId || "");
    const componentIds = Array.isArray(body.componentIds) ? [...new Set(body.componentIds.map(String))] : [];
    const capacity = String(body.tcCapacityText || "").trim();
    if (!tsNumber || tsNumber.length > 80 || !/^\d{4}-\d{2}-\d{2}$/.test(tsDate)) return bad("Enter a valid TS number and date.");
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000_000) return bad("Enter a valid amount in rupees.");
    if (!projectId) return bad("Select an RDSS project.");
    if (!Array.isArray(body.workLines) || !Array.isArray(body.materials)) return bad("Work lines and materials must be valid lists.");

    const sql = db();
    const result = await sql.begin(async (tx) => {
      const [sdn] = await tx`select id from sdns where id=${sdnId} and is_active limit 1`;
      const [project] = await tx`select id from projects where id=${projectId} and is_active limit 1`;
      if (!sdn || !project) throw new Error("INVALID_LOOKUP");
      for (const componentId of componentIds) {
        const [component] = await tx`
          select id from project_components where id=${componentId}
            and project_id=${projectId} and is_active limit 1
        `;
        if (!component) throw new Error("INVALID_COMPONENT");
      }

      const [record] = await tx`
        insert into ts_records (
          sdn_id, ts_number, ts_number_normalized, ts_date, project_id, amount_rupees,
          tc_capacity_text, tc_capacity_upper_kva, status, notes, created_by, confirmed_by, confirmed_at
        ) values (
          ${sdnId}, ${tsNumber}, ${normalized}, ${tsDate}::date, ${projectId}, ${amount},
          ${capacity || null}, ${upperCapacity(capacity)}, 'CONFIRMED', ${String(body.notes || "").trim() || null},
          ${access.userId}, ${access.userId}, now()
        ) returning id, sdn_id, ts_number, ts_date, amount_rupees::text as amount_rupees
      `;

      for (const componentId of componentIds) {
        await tx`insert into ts_component_links (ts_id, component_id) values (${record.id}, ${componentId})`;
      }
      const workLines = body.workLines.slice(0, 50);
      for (const work of workLines) {
        const type = work.type === "FEEDER" ? "FEEDER" : "WORK_LINE";
        const name = String(work.name || "").trim();
        if (!name) continue;
        await tx`insert into ts_work_lines (ts_id, type, name, remarks) values (${record.id}, ${type}, ${name}, ${String(work.remarks || "").trim() || null})`;
      }
      const materials = body.materials.slice(0, 100);
      for (const raw of materials) {
        if (!MATERIAL_CATEGORIES.includes(raw.category)) throw new Error("INVALID_MATERIAL");
        const material = normalizeMaterial(raw);
        if (!material.specification) throw new Error("INVALID_MATERIAL");
        await tx`
          insert into ts_material_entries (
            ts_id, category, specification, quantity, unit, input_quantity, input_unit
          ) values (
            ${record.id}, ${material.category}, ${material.specification}, ${material.quantity},
            ${material.unit}, ${material.inputQuantity}, ${material.inputUnit}
          )
        `;
      }
      const after = {
        ...record, project_id: projectId, component_ids: componentIds,
        work_lines: workLines, materials: materials,
      };
      await tx`
        insert into audit_logs (actor_user_id, action, entity_type, entity_id, after_data)
        values (${access.userId}, 'CREATE_TS', 'TS_RECORD', ${String(record.id)}, ${JSON.stringify(after)}::jsonb)
      `;
      return record;
    });

    return NextResponse.json({ record: result }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = (error as { code?: string; message?: string }).code;
    const message = (error as { message?: string }).message || "";
    if (code === "23505") return bad("This TS number already exists for the selected SDN.", 409);
    if (message === "INVALID_LOOKUP") return bad("Selected SDN or project is not valid.");
    if (message === "INVALID_COMPONENT") return bad("One or more selected components do not belong to this project.");
    if (message === "INVALID_MATERIAL") return bad("Check the material category, specification and quantity.");
    console.error("Bodeli TS create failed", error);
    return bad("TS could not be saved. Please check the form and try again.", 500);
  }
}
