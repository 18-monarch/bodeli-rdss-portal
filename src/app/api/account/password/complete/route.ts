import { NextResponse } from "next/server";
import { getAppAccess } from "@/lib/access";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const access = await getAppAccess();
    if (!access) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    if (!access.mustChangePassword) return NextResponse.json({ success: true });

    const rows = await db()`
      select a."updatedAt" as credential_updated_at,
        ua.temporary_password_issued_at
      from user_access ua
      join account a on a."userId" = ua.auth_user_id
      where ua.auth_user_id = ${access.userId}
        and a."providerId" = 'credential'
      limit 1
    `;
    if (!rows.length || !rows[0].temporary_password_issued_at ||
        new Date(rows[0].credential_updated_at).getTime() <= new Date(rows[0].temporary_password_issued_at).getTime()) {
      return NextResponse.json({
        error: "Change the temporary password before continuing.",
      }, { status: 403 });
    }

    await db().begin(async (tx) => {
      await tx`
        update user_access
        set must_change_password = false,
            temporary_password_issued_at = null,
            updated_at = now()
        where auth_user_id = ${access.userId}
      `;
      await tx`
        insert into audit_logs (actor_user_id, action, entity_type, entity_id, after_data)
        values (
          ${access.userId}, 'CHANGE_PASSWORD', 'USER_ACCESS', ${access.accessId},
          ${JSON.stringify({ passwordChanged: true })}::jsonb
        )
      `;
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Password setup completion failed", error);
    return NextResponse.json({ error: "Account setup could not be completed." }, { status: 500 });
  }
}
