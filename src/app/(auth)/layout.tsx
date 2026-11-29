import Link from "next/link";
import { Compass } from "lucide-react";

export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-screen flex-col justify-between bg-background px-8 py-12 text-foreground">
      <header className="mx-auto flex w-full max-w-md items-center justify-between">
        <Link
          href="/login"
          className="inline-flex items-center gap-2.5 text-sm font-medium tracking-tight text-foreground transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card text-foreground">
            <Compass className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>ProductivityHub</span>
        </Link>
        <span className="text-xs text-muted-foreground">Personal Life OS</span>
      </header>

      <main className="mx-auto my-auto w-full max-w-md py-12">{children}</main>

      <footer className="mx-auto w-full max-w-md border-t border-border pt-6 text-xs text-muted-foreground">
        Calm daily focus for goals, habits, tasks, and projects.
      </footer>
    </div>
  );
}
