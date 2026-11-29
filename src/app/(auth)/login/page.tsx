import type { Metadata } from "next";

import { LoginForm } from "@/components/auth/LoginForm";
import { NEXT_PARAM, sanitizeNextPath } from "@/lib/auth/routes";

export const metadata: Metadata = {
  title: "Sign in — ProductivityHub",
};

type SearchParams = Promise<{
  [key: string]: string | string[] | undefined;
}>;

export default async function LoginPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  const params = await searchParams;
  const rawNext = params[NEXT_PARAM];
  const nextPath = sanitizeNextPath(
    typeof rawNext === "string" ? rawNext : null,
  );
  const errorParam = params.error;
  const initialNotice =
    errorParam === "confirmation_failed"
      ? "That confirmation link is invalid or has expired. Sign in or request a new link."
      : null;

  return <LoginForm nextPath={nextPath} initialNotice={initialNotice} />;
}
