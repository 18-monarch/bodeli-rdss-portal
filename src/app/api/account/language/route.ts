import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAppAccess } from "@/lib/access";
import type { Language } from "@/lib/i18n";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const supportedLanguages: Language[] = ["en", "hi", "gu"];

export async function PATCH(request: Request) {
  try {
    const access = await getAppAccess();
    if (!access) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const body = await request.json() as { language?: unknown };
    const language = String(body.language || "") as Language;
    if (!supportedLanguages.includes(language)) {
      return NextResponse.json({ error: "Unsupported language." }, { status: 400 });
    }

    const rows = await db()`
      update user_access
      set preferred_language = ${language}, updated_at = now()
      where id = ${access.accessId}::uuid
        and auth_user_id = ${access.userId}
        and is_active = true
      returning preferred_language
    `;
    if (!rows.length) {
      return NextResponse.json({ error: "Active account access was not found." }, { status: 403 });
    }

    return NextResponse.json(
      { preferredLanguage: rows[0].preferred_language },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Language preference update failed", error);
    return NextResponse.json({ error: "Language preference could not be saved." }, { status: 500 });
  }
}
