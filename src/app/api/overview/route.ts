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
    const whereDate = range.start && range.end
      ? sql`and confirmed_at >= ${range.start} and confirmed_at < ${range.end}`
      : sql``;

    const [totals, sdns, materials, components] = await Promise.all([
      sql`
        select count(*)::int as ts_count,
          coalesce(sum(amount_rupees), 0)::text as amount_rupees
        from ts_records
        where status = 'CONFIRMED' and deleted_at is null and (${isAdmin} or sdn_id = ${access.sdnId}) ${whereDate}
      `,
      sql`
        select s.id, s.name,
          coalesce(x.ts_count, 0)::int as ts_count,
          coalesce(x.amount_rupees, '0') as amount_rupees,
          coalesce(w.work_line_count, 0)::int as work_line_count,
          coalesce(w.feeder_count, 0)::int as feeder_count
        from sdns s
        left join lateral (
          select count(*)::int as ts_count, coalesce(sum(t.amount_rupees),0)::text as amount_rupees
          from ts_records t where t.sdn_id=s.id and t.status='CONFIRMED'
            and t.deleted_at is null ${whereDate}
        ) x on true
        left join lateral (
          select count(*) filter (where type='WORK_LINE')::int as work_line_count,
            count(*) filter (where type='FEEDER')::int as feeder_count
          from ts_work_lines wl join ts_records t on t.id=wl.ts_id
          where t.sdn_id=s.id and t.status='CONFIRMED' and t.deleted_at is null ${whereDate}
        ) w on true
        where s.is_active and (${isAdmin} or s.id = ${access.sdnId}) order by s.sort_order
      `,
      sql`
        select s.id as sdn_id, s.name as sdn_name, m.category::text as category,
          m.unit, coalesce(sum(m.quantity),0)::text as quantity,
          count(distinct t.id)::int as ts_count
        from sdns s
        left join ts_records t on t.sdn_id=s.id and t.status='CONFIRMED'
          and t.deleted_at is null ${whereDate}
        left join ts_material_entries m on m.ts_id=t.id
        where s.is_active and (${isAdmin} or s.id = ${access.sdnId})
        group by s.id,s.name,m.category,m.unit
        having m.category is not null
        order by s.sort_order,m.category
      `,
      sql`
        select p.id as project_id, p.name as project_name,
          c.id as component_id, c.name as component_name,
          s.id as sdn_id, s.name as sdn_name,
          coalesce(component_totals.ts_count, 0)::int as ts_count,
          coalesce(component_totals.amount_rupees, '0') as amount_rupees,
          coalesce(line_totals.work_line_count, 0)::int as work_line_count
        from projects p
        join project_components c on c.project_id=p.id and c.is_active
        cross join sdns s
        left join lateral (
          select count(*)::int as ts_count,
            coalesce(sum(component_ts.amount_rupees), 0)::text as amount_rupees
          from (
            select distinct t.id, t.amount_rupees
            from ts_component_links l
            join ts_records t on t.id=l.ts_id
            where l.component_id=c.id and t.sdn_id=s.id
              and t.status='CONFIRMED' and t.deleted_at is null ${whereDate}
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
            ) ${whereDate}
        ) line_totals on true
        where p.is_active and s.is_active and (${isAdmin} or s.id = ${access.sdnId})
        order by p.display_order,c.display_order,s.sort_order
      `,
    ]);

    return NextResponse.json({
      range: { period: range.period, label: range.label },
      totals: totals[0],
      sdns,
      materials,
      components,
      viewer: { role: access.role, sdnId: access.sdnId },
      refreshed_at: new Date().toISOString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Bodeli overview failed", error);
    return NextResponse.json({ error: "Dashboard data is temporarily unavailable." }, { status: 503 });
  }
}
