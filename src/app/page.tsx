import { redirect } from "next/navigation";
import { getAppAccess } from "@/lib/access";
import PortalClient from "@/app/portal-client";
export const dynamic = "force-dynamic";
export default async function HomePage() {
  const access = await getAppAccess().catch(() => null);
  if (!access) redirect("/login");
  if (access.mustChangePassword) redirect("/change-password");
  return <PortalClient initialUser={{
    email: access.email,
    displayName: access.displayName,
    role: access.role,
    sdnId: access.sdnId,
    sdnName: access.sdnName,
    preferredLanguage: access.preferredLanguage,
  }} />;
}
