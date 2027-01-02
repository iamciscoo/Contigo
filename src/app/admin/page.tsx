import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppShell } from "@/components/AppShell";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import {
  ADMIN_COOKIE_NAME,
  isAdminConfigured,
  verifyAdminToken,
} from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin | Contigo",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const configured = isAdminConfigured();
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  const authenticated = configured && verifyAdminToken(token);

  return (
    <AppShell>
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-24 sm:px-6 lg:px-10">
        <AdminDashboardClient
          configured={configured}
          initialAuthenticated={authenticated}
        />
      </main>
    </AppShell>
  );
}
