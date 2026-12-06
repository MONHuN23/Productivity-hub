import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  PROGRESS_RING_SIZES,
  ProgressRing,
  clampProgressValue,
  computeProgressRingGeometry,
  formatProgressRingValue,
  resolveProgressRingStroke,
  type ProgressRingSize,
} from "@/components/ui/ProgressRing";

describe("ProgressRing pure helpers", () => {
  it("clamps and rounds numeric values safely into [0, 100]", () => {
    expect(clampProgressValue(-15)).toBe(0);
    expect(clampProgressValue(0)).toBe(0);
    expect(clampProgressValue(42.4)).toBe(42);
    expect(clampProgressValue(42.6)).toBe(43);
    expect(clampProgressValue(100)).toBe(100);
    expect(clampProgressValue(148)).toBe(100);
    expect(clampProgressValue(Number.NaN)).toBe(0);
    expect(clampProgressValue(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampProgressValue(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it("computes exact circle dimensions and stroke offsets for all 4 sizes", () => {
    const expectedDiameters: Record<ProgressRingSize, number> = {
      xs: 20,
      sm: 36,
      md: 48,
      lg: 64,
    };

    for (const [size, expectedDiameter] of Object.entries(expectedDiameters) as [
      ProgressRingSize,
      number,
    ][]) {
      const zero = computeProgressRingGeometry(size, 0);
      const half = computeProgressRingGeometry(size, 50);
      const full = computeProgressRingGeometry(size, 100);

      expect(zero.diameter).toBe(expectedDiameter);
      expect(zero.center).toBe(expectedDiameter / 2);
      expect(zero.radius).toBe(
        (expectedDiameter - PROGRESS_RING_SIZES[size].strokeWidth) / 2,
      );
      expect(zero.dashOffset).toBeCloseTo(zero.circumference, 6);
      expect(half.dashOffset).toBeCloseTo(half.circumference / 2, 6);
      expect(full.dashOffset).toBeCloseTo(0, 6);
    }
  });

  it("resolves semantic tone CSS tokens and validates custom hex colors", () => {
    expect(resolveProgressRingStroke("primary")).toBe("var(--primary)");
    expect(resolveProgressRingStroke("success")).toBe("var(--success)");
    expect(resolveProgressRingStroke("warning")).toBe("var(--warning)");
    expect(resolveProgressRingStroke("destructive")).toBe("var(--destructive)");
    expect(resolveProgressRingStroke("muted")).toBe("var(--muted-foreground)");
    expect(resolveProgressRingStroke("primary", "#3b82f6")).toBe("#3B82F6");
    expect(resolveProgressRingStroke("success", "  #22c55e ")).toBe("#22C55E");
    // Unsafe / invalid colors fall back cleanly to the semantic token
    expect(resolveProgressRingStroke("warning", "url(javascript:alert(1))")).toBe(
      "var(--warning)",
    );
    expect(resolveProgressRingStroke("primary", "not-a-color")).toBe(
      "var(--primary)",
    );
  });

  it("formats percentage labels by default and preserves custom valueText", () => {
    expect(formatProgressRingValue(75)).toBe("75%");
    expect(formatProgressRingValue(120)).toBe("100%");
    expect(formatProgressRingValue(60, "3/5")).toBe("3/5");
    expect(formatProgressRingValue(0, "—")).toBe("—");
  });
});

describe("ProgressRing markup rendering", () => {
  it("renders SVG dimensions and role=progressbar ARIA attributes for each size", () => {
    const sizes: readonly [ProgressRingSize, number][] = [
      ["xs", 20],
      ["sm", 36],
      ["md", 48],
      ["lg", 64],
    ];

    for (const [size, diameter] of sizes) {
      const html = renderToStaticMarkup(
        <ProgressRing
          size={size}
          value={75}
          ariaLabel={`Progress ${size}`}
        />,
      );

      expect(html).toContain('role="progressbar"');
      expect(html).toContain(`aria-label="Progress ${size}"`);
      expect(html).toContain('aria-valuenow="75"');
      expect(html).toContain('aria-valuemin="0"');
      expect(html).toContain('aria-valuemax="100"');
      expect(html).toContain(`width="${diameter}"`);
      expect(html).toContain(`height="${diameter}"`);
      expect(html).toContain(`viewBox="0 0 ${diameter} ${diameter}"`);
      expect(html).toContain('stroke="var(--ring-track)"');
      expect(html).toContain("motion-safe:transition-[stroke-dashoffset]");
      expect(html).toContain("motion-safe:duration-300");
    }
  });

  it("clamps out-of-range and NaN values in rendered ARIA and visible text", () => {
    const over = renderToStaticMarkup(
      <ProgressRing value={145} ariaLabel="Over max" />,
    );
    expect(over).toContain('aria-valuenow="100"');
    expect(over).toContain(">100%</span>");

    const under = renderToStaticMarkup(
      <ProgressRing value={-25} ariaLabel="Under min" />,
    );
    expect(under).toContain('aria-valuenow="0"');
    expect(under).toContain(">0%</span>");
    expect(under).toContain('stroke-opacity="0"');

    const nan = renderToStaticMarkup(
      <ProgressRing value={Number.NaN} ariaLabel="Not a number" />,
    );
    expect(nan).toContain('aria-valuenow="0"');
    expect(nan).toContain(">0%</span>");
  });

  it("hides cramped inner text on xs by default and renders beside when showValue is true", () => {
    const compactHtml = renderToStaticMarkup(
      <ProgressRing
        size="xs"
        value={50}
        tone="success"
        ariaLabel="Daily habits"
        title="1 of 2 habits"
      />,
    );
    expect(compactHtml).not.toContain(">50%</span>");
    expect(compactHtml).toContain('title="1 of 2 habits"');
    expect(compactHtml).toContain('stroke="var(--success)"');

    const besideHtml = renderToStaticMarkup(
      <ProgressRing
        size="xs"
        value={67}
        showValue
        valueText="2/3"
        ariaLabel="Daily habits"
      />,
    );
    expect(besideHtml).toContain(">2/3</span>");
    expect(besideHtml).not.toContain("absolute inset-0");
  });

  it("renders custom fraction valueText, aria-valuetext, and validated custom color", () => {
    const html = renderToStaticMarkup(
      <ProgressRing
        size="md"
        value={75}
        valueText="3/4"
        color="#10B981"
        ariaLabel="Weekly target"
        ariaValueText="3 of 4 check-ins this week"
      />,
    );

    expect(html).toContain(">3/4</span>");
    expect(html).toContain('aria-valuetext="3 of 4 check-ins this week"');
    expect(html).toContain('stroke="#10B981"');
  });
});
