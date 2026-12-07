import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAppAccess, isDivisionAdmin } from "@/lib/access";
import { getDateRange } from "@/lib/date-range";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const access = await getAppAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const url = new URL(request.url);
    const range = getDateRange(url);
    const sql = db();
    const dateFilter = range.start && range.end
      ? sql`and t.confirmed_at >= ${range.start} and t.confirmed_at < ${range.end}`
      : sql``;
    const detailSdnFilter = isDivisionAdmin(access) ? sql`` : sql`and t.sdn_id=${access.sdnId}`;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Bodeli RDSS Portal";
    workbook.created = new Date();
    workbook.properties.title = "Bodeli RDSS Cumulative Summary — " + range.label;
    workbook.subject = "TS Register and RDSS progress summary";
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
      where s.is_active group by s.id,s.name,s.sort_order order by s.sort_order
    `;
    for (const row of amountRows) amountSheet.addRow([row.name,row.ts_count,Number(row.amount_rupees)]);

    const materialSheet = workbook.addWorksheet("SDN Material");
    prepare(materialSheet, ["SDN","Material Category","Unit","Total Quantity","TS Count"]);
    const materialRows = await sql`
      select s.name as sdn_name,m.category::text as category,m.unit,
        sum(m.quantity)::text as quantity,count(distinct t.id)::int as ts_count
      from sdns s join ts_records t on t.sdn_id=s.id
      join ts_material_entries m on m.ts_id=t.id
      where s.is_active and t.status='CONFIRMED' and t.deleted_at is null ${dateFilter}
      group by s.id,s.name,s.sort_order,m.category,m.unit order by s.sort_order,m.category
    `;
    for (const row of materialRows) materialSheet.addRow([row.sdn_name,row.category,row.unit,Number(row.quantity),row.ts_count]);

    const componentSheet = workbook.addWorksheet("Project Components");
    prepare(componentSheet, ["Project","Component","SDN","TS Count","Work Line Count"]);
    const componentRows = await sql`
      select p.name as project_name,c.name as component_name,s.name as sdn_name,
        count(distinct t.id)::int as ts_count,count(distinct wl.id)::int as work_line_count
      from projects p join project_components c on c.project_id=p.id and c.is_active
      cross join sdns s
      left join ts_component_links l on l.component_id=c.id
      left join ts_records t on t.id=l.ts_id and t.sdn_id=s.id and t.status='CONFIRMED' and t.deleted_at is null ${dateFilter}
      left join ts_work_lines wl on wl.ts_id=t.id
      where p.is_active and s.is_active
      group by p.id,p.name,p.display_order,c.id,c.name,c.display_order,s.id,s.name,s.sort_order
      order by p.display_order,c.display_order,s.sort_order
    `;
    for (const row of componentRows) componentSheet.addRow([row.project_name,row.component_name,row.sdn_name,row.ts_count,row.work_line_count]);

    for (const sheet of workbook.worksheets) {
      sheet.columns.forEach((column) => { column.width = Math.min(48, Math.max(14, String(column.header || "").length + 4)); });
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber > 1) row.alignment = { vertical: "top", wrapText: true };
      });
    }
    tsSheet.getColumn(5).numFmt = '"₹"#,##0.00';
    amountSheet.getColumn(3).numFmt = '"₹"#,##0.00';

    const buffer = await workbook.xlsx.writeBuffer();
    const bytes = Buffer.from(buffer);
    const fileName = "Bodeli_RDSS_" + range.period.toUpperCase() + "_Summary.xlsx";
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
