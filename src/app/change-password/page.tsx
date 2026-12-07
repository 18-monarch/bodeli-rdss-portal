import { redirect } from "next/navigation";
import { getAppAccess } from "@/lib/access";
import ChangePasswordForm from "./form";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const access = await getAppAccess().catch(() => null);
  if (!access) redirect("/login");
  if (!access.mustChangePassword) redirect("/");
  return <ChangePasswordForm displayName={access.displayName} email={access.email} preferredLanguage={access.preferredLanguage} />;
}
