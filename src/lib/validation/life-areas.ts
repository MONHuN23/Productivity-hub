import { z } from "zod";

export const LIFE_AREA_NAME_MAX = 80;
export const LIFE_AREA_SORT_MIN = -10_000;
export const LIFE_AREA_SORT_MAX = 10_000;

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export interface ColorPreset {
  readonly name: string;
  readonly hex: string;
}

export const LIFE_AREA_COLOR_PRESETS: readonly ColorPreset[] = [
  { name: "Sage", hex: "#4D7C5B" },
  { name: "Slate Blue", hex: "#486B8A" },
  { name: "Ochre", hex: "#B3832D" },
  { name: "Terracotta", hex: "#B85D3B" },
  { name: "Plum", hex: "#7C537A" },
  { name: "Teal", hex: "#3C7A7A" },
  { name: "Rust", hex: "#A64B4B" },
  { name: "Warm Stone", hex: "#6B655E" },
] as const;

export interface StarterLifeArea {
  readonly name: string;
  readonly color: string;
  readonly sort_order: number;
}

export const STARTER_LIFE_AREAS: readonly StarterLifeArea[] = [
  { name: "Health & Fitness", color: "#4D7C5B", sort_order: 10 },
  { name: "Career & Work", color: "#486B8A", sort_order: 20 },
  { name: "Learning & Growth", color: "#7C537A", sort_order: 30 },
  { name: "Finance", color: "#B3832D", sort_order: 40 },
  { name: "Relationships", color: "#B85D3B", sort_order: 50 },
  { name: "Personal Projects", color: "#3C7A7A", sort_order: 60 },
] as const;

export function normalizeHexColor(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (!HEX_COLOR_PATTERN.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

export const lifeAreaColorSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed.toUpperCase();
  })
  .refine(
    (value) => value === null || HEX_COLOR_PATTERN.test(value),
    "Choose a valid hex color (for example #4D7C5B).",
  );

export const lifeAreaSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name for this life area.")
    .max(
      LIFE_AREA_NAME_MAX,
      `Life area name must be ${LIFE_AREA_NAME_MAX} characters or fewer.`,
    ),
  color: lifeAreaColorSchema,
  sort_order: z
    .number({ error: "Sort order must be a whole number." })
    .int("Sort order must be a whole number.")
    .min(
      LIFE_AREA_SORT_MIN,
      `Sort order must be between ${LIFE_AREA_SORT_MIN} and ${LIFE_AREA_SORT_MAX}.`,
    )
    .max(
      LIFE_AREA_SORT_MAX,
      `Sort order must be between ${LIFE_AREA_SORT_MIN} and ${LIFE_AREA_SORT_MAX}.`,
    ),
});

export type LifeAreaInput = z.infer<typeof lifeAreaSchema>;

export type CrudErrorKind = "offline" | "error";

export interface MappedCrudError {
  readonly kind: CrudErrorKind;
  readonly message: string;
}

type ErrorLike = {
  readonly code?: string;
  readonly status?: number;
  readonly message?: string;
  readonly name?: string;
};

export function isLikelyNetworkFailure(
  error: unknown,
  isOnline = true,
): boolean {
  if (!isOnline) return true;
  if (typeof error !== "object" || error === null) return false;
  const err = error as ErrorLike;
  if (err.status === 0) return true;
  const msg = String(err.message ?? "").toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed") ||
    msg.includes("aborted")
  );
}

/**
 * Maps Supabase/Postgres errors from life_areas mutations into safe,
 * plain-English messages without exposing raw database details.
 */
export function mapLifeAreaError(
  error: unknown,
  action: "create" | "update" | "delete" | "starter" | "reorder",
  isOnline = true,
): MappedCrudError {
  if (isLikelyNetworkFailure(error, isOnline)) {
    return {
      kind: "offline",
      message:
        "You appear to be offline or the connection was interrupted. Check your internet connection and try again.",
    };
  }

  const err =
    typeof error === "object" && error !== null ? (error as ErrorLike) : null;
  const code = String(err?.code ?? "");

  if (code === "23503" && action === "delete") {
    return {
      kind: "error",
      message:
        "This life area still has goals assigned to it. Move or delete those goals before deleting the life area.",
    };
  }

  if (code === "23505") {
    if (action === "starter") {
      return {
        kind: "error",
        message:
          "Some starter life areas already exist in your account. Reload to see your current list.",
      };
    }
    return {
      kind: "error",
      message:
        "A life area with that name already exists. Choose a different name.",
    };
  }

  if (code === "23514") {
    return {
      kind: "error",
      message: "Check the life area name and sort order, then try again.",
    };
  }

  if (code === "42501" || err?.status === 401 || err?.status === 403) {
    return {
      kind: "error",
      message:
        "Your session may have expired. Sign in again to save changes to your life areas.",
    };
  }

  switch (action) {
    case "create":
      return {
        kind: "error",
        message: "Unable to create the life area right now. Please try again.",
      };
    case "update":
      return {
        kind: "error",
        message: "Unable to update the life area right now. Please try again.",
      };
    case "delete":
      return {
        kind: "error",
        message: "Unable to delete the life area right now. Please try again.",
      };
    case "starter":
      return {
        kind: "error",
        message: "Unable to add starter life areas right now. Please try again.",
      };
    case "reorder":
      return {
        kind: "error",
        message: "Unable to reorder life areas right now. Please try again.",
      };
  }
}
