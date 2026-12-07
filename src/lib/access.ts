import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Language } from "@/lib/i18n";

export type AppAccess = {
  userId: string;
  accessId: string;
  email: string;
  displayName: string;
  role: "DIVISION_ADMIN" | "SDN_STAFF";
  sdnId: string | null;
  sdnName: string | null;
  mustChangePassword: boolean;
  preferredLanguage: Language;
};

export async function getAppAccess(): Promise<AppAccess | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return null;

  const rows = await db()`
    select ua.id as access_id, ua.auth_user_id as user_id,
      ua.official_email as email, ua.display_name, ua.role::text as role,
      ua.sdn_id, s.name as sdn_name, ua.must_change_password,
      coalesce(ua.preferred_language, 'en') as preferred_language
    from user_access ua left join sdns s on s.id = ua.sdn_id
    where ua.auth_user_id = ${session.user.id} and ua.is_active = true
    limit 1
  `;

  if (!rows.length) return null;

  return {
    userId: String(rows[0].user_id),
    accessId: String(rows[0].access_id),
    email: String(rows[0].email),
    displayName: String(rows[0].display_name),
    role: rows[0].role as AppAccess["role"],
    sdnId: rows[0].sdn_id ? String(rows[0].sdn_id) : null,
    sdnName: rows[0].sdn_name ? String(rows[0].sdn_name) : null,
    mustChangePassword: Boolean(rows[0].must_change_password),
    preferredLanguage: String(rows[0].preferred_language || "en") as Language,
  };
}

export const isDivisionAdmin = (access: AppAccess) => access.role === "DIVISION_ADMIN";

/**
 * Portal APIs require a completed first-login credential change. Keep the
 * account-setup and session endpoints on getAppAccess so users can complete it.
 */
export async function getPortalAccess(): Promise<AppAccess | null> {
  const access = await getAppAccess();
  return access && !access.mustChangePassword ? access : null;
}
