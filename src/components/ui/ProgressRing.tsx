import { cn } from "@/lib/utils";
import { normalizeHexColor } from "@/lib/validation/life-areas";

export type ProgressRingSize = "xs" | "sm" | "md" | "lg";

export type ProgressRingTone =
  | "primary"
  | "success"
  | "warning"
  | "destructive"
  | "muted";

export interface ProgressRingSizeSpec {
  readonly diameter: number;
  readonly strokeWidth: number;
  readonly textClass: string;
}

export const PROGRESS_RING_SIZES: Record<
  ProgressRingSize,
  ProgressRingSizeSpec
> = {
  xs: { diameter: 20, strokeWidth: 2.5, textClass: "text-[11px] font-medium" },
  sm: { diameter: 36, strokeWidth: 3.25, textClass: "text-[10px] font-semibold" },
  md: { diameter: 48, strokeWidth: 4, textClass: "text-xs font-semibold" },
  lg: { diameter: 64, strokeWidth: 5, textClass: "text-sm font-semibold" },
};

const TONE_STROKE_MAP: Record<ProgressRingTone, string> = {
  primary: "var(--primary)",
  success: "var(--success)",
  warning: "var(--warning)",
  destructive: "var(--destructive)",
  muted: "var(--muted-foreground)",
};

export interface ProgressRingGeometry {
  readonly diameter: number;
  readonly strokeWidth: number;
  readonly center: number;
  readonly radius: number;
  readonly circumference: number;
  readonly dashOffset: number;
  readonly percent: number;
}

/** Clamps any numeric progress input to an integer in `[0, 100]` (`NaN`/non-finite → `0`). */
export function clampProgressValue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(100, Math.max(0, value)));
}

/** Computes crisp SVG circle geometry for a given size preset and progress percentage. */
export function computeProgressRingGeometry(
  size: ProgressRingSize,
  value: number,
): ProgressRingGeometry {
  const { diameter, strokeWidth } = PROGRESS_RING_SIZES[size];
  const percent = clampProgressValue(value);
  const center = diameter / 2;
  const radius = (diameter - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - percent / 100);

  return {
    diameter,
    strokeWidth,
    center,
    radius,
    circumference,
    dashOffset,
    percent,
  };
}

/**
 * Resolves the SVG stroke color for `ProgressRing`.
 * A valid hex `color` (such as a Life Area accent) takes precedence over `tone`;
 * invalid or omitted colors safely fall back to the semantic CSS custom property.
 */
export function resolveProgressRingStroke(
  tone: ProgressRingTone = "primary",
  color?: string | null,
): string {
  const normalized = normalizeHexColor(color);
  if (normalized) return normalized;
  return TONE_STROKE_MAP[tone];
}

/** Formats the visible value label for `ProgressRing`. */
export function formatProgressRingValue(
  value: number,
  valueText?: string,
): string {
  if (valueText !== undefined) return valueText;
  return `${clampProgressValue(value)}%`;
}

export interface ProgressRingProps {
  /** Progress percentage from 0 to 100 (clamped automatically). */
  readonly value: number;
  /** Visual size preset: `xs` (20px), `sm` (36px), `md` (48px), `lg` (64px). */
  readonly size?: ProgressRingSize;
  /** Semantic color token when no valid custom hex `color` is supplied. */
  readonly tone?: ProgressRingTone;
  /** Optional Life Area hex accent color (validated via `normalizeHexColor`). */
  readonly color?: string | null;
  /** Accessible name describing what this ring measures. */
  readonly ariaLabel: string;
  /** Optional detailed screen-reader text (e.g. `"3 of 4 check-ins this week"`). */
  readonly ariaValueText?: string;
  /** Whether to render a visible label (`true` by default on `sm`/`md`/`lg`, `false` on `xs`). */
  readonly showValue?: boolean;
  /** Custom visible text (e.g. `"3/4"` or `"—"`). Defaults to `"<percent>%"`. */
  readonly valueText?: string;
  /** Optional placement of visible text. `xs` always places visible text beside the ring. */
  readonly valuePlacement?: "center" | "beside";
  /** Optional native tooltip title. */
  readonly title?: string;
  readonly className?: string;
  readonly valueClassName?: string;
}

export function ProgressRing({
  value,
  size = "md",
  tone = "primary",
  color,
  ariaLabel,
  ariaValueText,
  showValue,
  valueText,
  valuePlacement,
  title,
  className,
  valueClassName,
}: ProgressRingProps) {
  const geometry = computeProgressRingGeometry(size, value);
  const spec = PROGRESS_RING_SIZES[size];
  const strokeColor = resolveProgressRingStroke(tone, color);
  const shouldShowValue = showValue ?? size !== "xs";
  const resolvedPlacement =
    size === "xs" ? "beside" : (valuePlacement ?? "center");
  const displayValue = formatProgressRingValue(geometry.percent, valueText);

  const svg = (
    <svg
      width={geometry.diameter}
      height={geometry.diameter}
      viewBox={`0 0 ${geometry.diameter} ${geometry.diameter}`}
      aria-hidden="true"
      className="shrink-0 -rotate-90"
    >
      <circle
        cx={geometry.center}
        cy={geometry.center}
        r={geometry.radius}
        fill="none"
        stroke="var(--ring-track)"
        strokeWidth={geometry.strokeWidth}
      />
      <circle
        cx={geometry.center}
        cy={geometry.center}
        r={geometry.radius}
        fill="none"
        stroke={strokeColor}
        strokeWidth={geometry.strokeWidth}
        strokeLinecap="round"
        strokeDasharray={geometry.circumference}
        strokeDashoffset={geometry.dashOffset}
        strokeOpacity={geometry.percent === 0 ? 0 : 1}
        className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-300 motion-safe:ease-out"
      />
    </svg>
  );

  if (resolvedPlacement === "beside") {
    return (
      <span
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuenow={geometry.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={ariaValueText}
        title={title}
        className={cn("inline-flex shrink-0 items-center gap-1.5", className)}
      >
        {svg}
        {shouldShowValue ? (
          <span
            className={cn(
              "tabular-nums leading-none text-foreground",
              spec.textClass,
              valueClassName,
            )}
          >
            {displayValue}
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <span
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={geometry.percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={ariaValueText}
      title={title}
      style={{ width: geometry.diameter, height: geometry.diameter }}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        className,
      )}
    >
      {svg}
      {shouldShowValue ? (
        <span
          className={cn(
            "pointer-events-none absolute inset-0 flex items-center justify-center tabular-nums leading-none tracking-tight text-foreground",
            spec.textClass,
            valueClassName,
          )}
        >
          {displayValue}
        </span>
      ) : null}
    </span>
  );
}
