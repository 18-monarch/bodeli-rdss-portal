import { NextResponse } from "next/server";
import { getAppAccess } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const access = await getAppAccess();
    if (!access) return NextResponse.json({ authenticated: false }, {
      headers: { "Cache-Control": "no-store" },
    });
    return NextResponse.json({
      authenticated: true,
      user: {
        email: access.email,
        displayName: access.displayName,
        role: access.role,
        sdnId: access.sdnId,
        sdnName: access.sdnName,
        mustChangePassword: access.mustChangePassword,
        preferredLanguage: access.preferredLanguage,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({
      authenticated: false,
      error: "Session could not be verified.",
    }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
