import { redirect } from "next/navigation";

import { Sidebar } from "@/components/layout/Sidebar";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function AppShellLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  return (
    <div className="flex min-h-screen min-w-[1024px] bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:border focus:border-border focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground"
      >
        Skip to main content
      </a>

      <Sidebar userEmail={user.email ?? null} />

      <main id="main-content" className="min-w-0 flex-1 px-12 py-10">
        <div className="mx-auto w-full max-w-4xl">{children}</div>
      </main>
    </div>
  );
}
