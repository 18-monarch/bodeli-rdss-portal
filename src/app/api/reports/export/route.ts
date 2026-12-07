import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getPortalAccess, isDivisionAdmin } from "@/lib/access";
import { getDateRange } from "@/lib/date-range";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const access = await getPortalAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const isAdmin = isDivisionAdmin(access);
    if (!isAdmin && !access.sdnId) {
      return NextResponse.json({ error: "Your account is not assigned to an SDN." }, { status: 403 });
    }

    const url = new URL(request.url);
    const range = getDateRange(url);
    const sql = db();
    const dateFilter = range.start && range.end
      ? sql`and t.confirmed_at >= ${range.start} and t.confirmed_at < ${range.end}`
      : sql``;
    const detailSdnFilter = isAdmin ? sql`` : sql`and t.sdn_id=${access.sdnId}`;
    // Scope every SDN-level worksheet in SQL. Never rely on client-side hiding.
    const summarySdnFilter = isAdmin ? sql`` : sql`and s.id=${access.sdnId}`;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Bodeli RDSS Portal";
    workbook.created = new Date();
    const titleStyle = { font: { bold: true, color: { argb: "FFFFFFFF" } }, fill: { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FF15324B" } } };
    const prepare = (sheet: ExcelJS.Worksheet, headers: string[]) => {
      sheet.addRow(headers);
      sheet.getRow(1).eachCell((cell) => { cell.font = titleStyle.font; cell.fill = titleStyle.fill; });
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
    };

    const tsSheet = workbook.addWorksheet("TS Register");
    prepare(tsSheet, ["SDN","TS Number","TS Date","Confirmation Time (IST)","Amount (₹)","Project","Components","TC Capacity","Feeders","Work Lines","Materials","Notes"]);
    const tsRows = await sql`
      select t.id,s.name as sdn_name,t.ts_number,t.ts_date,t.confirmed_at,
        t.amount_rupees::text as amount_rupees,p.name as project_name,t.tc_capacity_text,t.notes,
        coalesce((select string_agg(c.name, '; ' order by c.display_order)
          from ts_component_links l join project_components c on c.id=l.component_id where l.ts_id=t.id),'') as components,
        coalesce((select string_agg(w.name, '; ' order by w.created_at) from ts_work_lines w where w.ts_id=t.id and w.type='FEEDER'),'') as feeders,
        coalesce((select string_agg(w.name, '; ' order by w.created_at) from ts_work_lines w where w.ts_id=t.id and w.type='WORK_LINE'),'') as work_lines,
        coalesce((select string_agg(m.category::text || ': ' || m.specification || ' — ' || m.quantity::text || ' ' || m.unit, '; ' order by m.created_at)
          from ts_material_entries m where m.ts_id=t.id),'') as materials
      from ts_records t join sdns s on s.id=t.sdn_id join projects p on p.id=t.project_id
      where t.status='CONFIRMED' and t.deleted_at is null ${dateFilter} ${detailSdnFilter}
      order by s.sort_order,t.confirmed_at desc
    `;
    for (const row of tsRows) tsSheet.addRow([
      row.sdn_name,row.ts_number,row.ts_date,row.confirmed_at ? new Date(row.confirmed_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}) : "",
      Number(row.amount_rupees),row.project_name,row.components,row.tc_capacity_text,row.feeders,row.work_lines,row.materials,row.notes,
    ]);

    const amountSheet = workbook.addWorksheet("SDN TS Amount");
    prepare(amountSheet, ["SDN","TS Count","Total TS Amount (₹)"]);
    const amountRows = await sql`
      select s.name,count(t.id)::int as ts_count,coalesce(sum(t.amount_rupees),0)::text as amount_rupees
      from sdns s left join ts_records t on t.sdn_id=s.id and t.status='CONFIRMED' and t.deleted_at is null ${dateFilter}
      where s.is_active ${summarySdnFilter} group by s.id,s.name,s.sort_order order by s.sort_order
    `;
    for (const row of amountRows) amountSheet.addRow([row.name,row.ts_count,Number(row.amount_rupees)]);

    const materialSheet = workbook.addWorksheet("SDN Material");
    prepare(materialSheet, ["SDN","Material Category","Unit","Total Quantity","TS Count"]);
    const materialRows = await sql`
      select s.name as sdn_name,m.category::text as category,m.unit,
        sum(m.quantity)::text as quantity,count(distinct t.id)::int as ts_count
      from sdns s join ts_records t on t.sdn_id=s.id
      join ts_material_entries m on m.ts_id=t.id
      where s.is_active and t.status='CONFIRMED' and t.deleted_at is null ${dateFilter} ${summarySdnFilter}
      group by s.id,s.name,s.sort_order,m.category,m.unit order by s.sort_order,m.category
    `;
    for (const row of materialRows) materialSheet.addRow([row.sdn_name,row.category,row.unit,Number(row.quantity),row.ts_count]);

    const componentSheet = workbook.addWorksheet("Project Components");
    prepare(componentSheet, ["Project","Component","SDN","TS Count","Linked TS Amount (₹)","Work Line Count"]);
    const componentRows = await sql`
      select p.id as project_id,p.name as project_name,
        c.id as component_id,c.name as component_name,
        s.name as sdn_name,
        coalesce(component_totals.ts_count,0)::int as ts_count,
        coalesce(component_totals.amount_rupees,'0') as amount_rupees,
        coalesce(line_totals.work_line_count,0)::int as work_line_count
      from projects p
      join project_components c on c.project_id=p.id and c.is_active
      cross join sdns s
      left join lateral (
        select count(*)::int as ts_count,
          coalesce(sum(component_ts.amount_rupees),0)::text as amount_rupees
        from (
          select distinct t.id,t.amount_rupees
          from ts_component_links l
          join ts_records t on t.id=l.ts_id
          where l.component_id=c.id and t.sdn_id=s.id
            and t.status='CONFIRMED' and t.deleted_at is null ${dateFilter}
        ) component_ts
      ) component_totals on true
      left join lateral (
        select count(wl.id)::int as work_line_count
        from ts_work_lines wl
        join ts_records t on t.id=wl.ts_id
        where wl.type='WORK_LINE' and t.sdn_id=s.id
          and t.status='CONFIRMED' and t.deleted_at is null
          and exists (
            select 1 from ts_component_links l
            where l.ts_id=t.id and l.component_id=c.id
          ) ${dateFilter}
      ) line_totals on true
      where p.is_active and s.is_active ${summarySdnFilter}
      order by p.display_order,c.display_order,s.sort_order
    `;

    let activeComponentKey = "";
    let activeProjectName = "";
    let activeComponentName = "";
    let divisionTsCount = 0;
    let divisionAmount = 0;
    let divisionWorkLineCount = 0;
    const appendDivisionTotal = () => {
      // SDN Staff must not receive division-wide totals in their workbook.
      if (!isAdmin || !activeComponentKey) return;
      const totalRow = componentSheet.addRow([
        activeProjectName,activeComponentName,"DIVISION TOTAL",
        divisionTsCount,divisionAmount,divisionWorkLineCount,
      ]);
      totalRow.font = { bold: true };
      totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEAF0F5" } };
    };

    for (const row of componentRows) {
      const componentKey = String(row.project_id) + ":" + String(row.component_id);
      if (componentKey !== activeComponentKey) {
        appendDivisionTotal();
        activeComponentKey = componentKey;
        activeProjectName = row.project_name;
        activeComponentName = row.component_name;
        divisionTsCount = 0;
        divisionAmount = 0;
        divisionWorkLineCount = 0;
      }
      const amount = Number(row.amount_rupees || 0);
      componentSheet.addRow([
        row.project_name,row.component_name,row.sdn_name,
        row.ts_count,amount,row.work_line_count,
      ]);
      divisionTsCount += Number(row.ts_count || 0);
      divisionAmount += amount;
      divisionWorkLineCount += Number(row.work_line_count || 0);
    }
    appendDivisionTotal();

    componentSheet.addRow([]);
    const attributionNote = componentSheet.addRow([
      "REPORTING NOTE",
      isAdmin
        ? "Linked TS Amount shows the full TS amount against every component linked to that TS. The amount is not split or allocated between components, so do not add component linked amounts to calculate the unique division-wide TS amount."
        : "Linked TS Amount shows the full TS amount against every component linked to that TS. The amount is not split or allocated between components, so do not add component linked amounts to calculate the unique SDN TS amount shown on the SDN TS Amount worksheet.",
    ]);
    componentSheet.mergeCells(attributionNote.number, 2, attributionNote.number, 6);
    attributionNote.font = { italic: true, color: { argb: "FF475569" } };
    attributionNote.getCell(1).font = { bold: true, color: { argb: "FF15324B" } };
    attributionNote.getCell(2).alignment = { vertical: "middle", wrapText: true };
    attributionNote.height = 36;

    const columnWidths: Record<string, number[]> = {
      "TS Register": [14, 18, 14, 24, 18, 26, 34, 18, 34, 34, 48, 36],
      "SDN TS Amount": [20, 14, 26],
      "SDN Material": [20, 32, 12, 20, 14],
      "Project Components": [26, 34, 20, 14, 26, 18],
    };
    for (const sheet of workbook.worksheets) {
      (columnWidths[sheet.name] || []).forEach((width, index) => {
        sheet.getColumn(index + 1).width = width;
      });
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber > 1) row.alignment = { vertical: "top", wrapText: true };
      });
    }
    tsSheet.getColumn(5).numFmt = '"₹"#,##0.00';
    amountSheet.getColumn(3).numFmt = '"₹"#,##0.00';
    componentSheet.getColumn(5).numFmt = '"₹"#,##0.00';

    const buffer = await workbook.xlsx.writeBuffer();
    const bytes = Buffer.from(buffer);
    const scopeName = isAdmin
      ? "Division"
      : ((access.sdnName || "My_SDN").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "My_SDN");
    const fileName = "Bodeli_RDSS_" + scopeName + "_" + range.period.toUpperCase() + "_Summary.xlsx";
    return new Response(bytes, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="' + fileName + '"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Excel export failed", error);
    return NextResponse.json({ error: "Excel report could not be generated." }, { status: 500 });
  }
}
