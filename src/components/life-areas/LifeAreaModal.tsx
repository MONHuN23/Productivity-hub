"use client";

import { useRef, useState } from "react";
import { AlertCircle, Check, Loader2, WifiOff } from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import type { LifeAreaRecord } from "@/lib/goals/progress-summary";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  HEX_COLOR_PATTERN,
  LIFE_AREA_COLOR_PRESETS,
  LIFE_AREA_NAME_MAX,
  lifeAreaSchema,
  mapLifeAreaError,
  normalizeHexColor,
} from "@/lib/validation/life-areas";

interface LifeAreaModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly mode: "create" | "edit";
  readonly initialArea?: LifeAreaRecord | null;
  readonly suggestedSortOrder: number;
  readonly onSaved: (area: LifeAreaRecord, mode: "create" | "edit") => void;
}

type FieldErrors = {
  name?: string;
  color?: string;
  sort_order?: string;
};

type SubmitError = {
  kind: "error" | "offline";
  message: string;
} | null;

export function LifeAreaModal({
  open,
  onClose,
  mode,
  initialArea,
  suggestedSortOrder,
  onSaved,
}: LifeAreaModalProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(() =>
    mode === "edit" && initialArea ? initialArea.name : "",
  );
  const [color, setColor] = useState<string>(() =>
    mode === "edit" && initialArea
      ? (normalizeHexColor(initialArea.color) ?? "")
      : (LIFE_AREA_COLOR_PRESETS[0]?.hex ?? "#4D7C5B"),
  );
  const [sortOrderText, setSortOrderText] = useState(() =>
    mode === "edit" && initialArea
      ? String(initialArea.sort_order)
      : String(suggestedSortOrder),
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<SubmitError>(null);
  const [isSaving, setIsSaving] = useState(false);

  const pickerValue = HEX_COLOR_PATTERN.test(color.trim())
    ? color.trim()
    : "#6B655E";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsedSortOrder =
      sortOrderText.trim() === "" ? Number.NaN : Number(sortOrderText.trim());

    const parsed = lifeAreaSchema.safeParse({
      name,
      color: color.trim() === "" ? null : color.trim(),
      sort_order: parsedSortOrder,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "name" && !nextErrors.name) nextErrors.name = issue.message;
        if (key === "color" && !nextErrors.color)
          nextErrors.color = issue.message;
        if (key === "sort_order" && !nextErrors.sort_order) {
          nextErrors.sort_order = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSubmitError({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to save this life area.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = createBrowserSupabaseClient();

      if (mode === "edit" && initialArea) {
        const { data, error } = await supabase
          .from("life_areas")
          .update({
            name: parsed.data.name,
            color: parsed.data.color,
            sort_order: parsed.data.sort_order,
          })
          .eq("id", initialArea.id)
          .select("id, name, color, sort_order, created_at, updated_at")
          .single();

        if (error || !data) {
          const online =
            typeof navigator === "undefined" ? true : navigator.onLine;
          setSubmitError(mapLifeAreaError(error, "update", online));
          setIsSaving(false);
          return;
        }

        onSaved(data, "edit");
        onClose();
        return;
      }

      const { data, error } = await supabase
        .from("life_areas")
        .insert({
          name: parsed.data.name,
          color: parsed.data.color,
          sort_order: parsed.data.sort_order,
        })
        .select("id, name, color, sort_order, created_at, updated_at")
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        setSubmitError(mapLifeAreaError(error, "create", online));
        setIsSaving(false);
        return;
      }

      onSaved(data, "create");
      onClose();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setSubmitError(
        mapLifeAreaError(error, mode === "edit" ? "update" : "create", online),
      );
      setIsSaving(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={isSaving}
      title={mode === "edit" ? "Edit Life Area" : "New Life Area"}
      titleId="life-area-modal-title"
      description="Group related goals under a broad domain of your life."
      descriptionId="life-area-modal-desc"
      initialFocusRef={nameInputRef}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {submitError ? (
          <div
            role="alert"
            className={cn(
              "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm",
              submitError.kind === "offline"
                ? "border-border bg-secondary/70 text-foreground"
                : "border-destructive/30 bg-destructive/10 text-foreground",
            )}
          >
            {submitError.kind === "offline" ? (
              <WifiOff
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
            )}
            <p>{submitError.message}</p>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="life-area-name"
              className="text-sm font-medium text-foreground"
            >
              Name
            </label>
            <span className="text-xs text-muted-foreground">
              {name.trim().length}/{LIFE_AREA_NAME_MAX}
            </span>
          </div>
          <input
            ref={nameInputRef}
            id="life-area-name"
            name="name"
            type="text"
            maxLength={LIFE_AREA_NAME_MAX}
            value={name}
            disabled={isSaving}
            onChange={(event) => {
              setName(event.target.value);
              if (fieldErrors.name) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }
            }}
            placeholder="e.g., Health & Fitness"
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={
              fieldErrors.name ? "life-area-name-error" : undefined
            }
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          />
          {fieldErrors.name ? (
            <p id="life-area-name-error" className="text-xs text-destructive">
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium text-foreground">
            Accent color
          </legend>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Preset accent colors"
          >
            {LIFE_AREA_COLOR_PRESETS.map((preset) => {
              const selected =
                color.trim().toUpperCase() === preset.hex.toUpperCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    setColor(preset.hex);
                    if (fieldErrors.color) {
                      setFieldErrors((prev) => ({ ...prev, color: undefined }));
                    }
                  }}
                  aria-label={`Select ${preset.name} (${preset.hex})`}
                  aria-pressed={selected}
                  title={preset.name}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full border transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
                    selected
                      ? "border-foreground ring-2 ring-ring ring-offset-2 ring-offset-card"
                      : "border-border",
                  )}
                  style={{ backgroundColor: preset.hex }}
                >
                  {selected ? (
                    <Check
                      className="h-3.5 w-3.5 text-white drop-shadow-xs"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <input
              id="life-area-color-picker"
              type="color"
              value={pickerValue}
              disabled={isSaving}
              onChange={(event) => {
                setColor(event.target.value.toUpperCase());
                if (fieldErrors.color) {
                  setFieldErrors((prev) => ({ ...prev, color: undefined }));
                }
              }}
              aria-label="Pick custom accent color"
              className="h-9 w-11 cursor-pointer rounded-md border border-input bg-background p-1 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <label htmlFor="life-area-color-hex" className="sr-only">
              Hex color code
            </label>
            <input
              id="life-area-color-hex"
              name="color"
              type="text"
              value={color}
              disabled={isSaving}
              onChange={(event) => {
                setColor(event.target.value);
                if (fieldErrors.color) {
                  setFieldErrors((prev) => ({ ...prev, color: undefined }));
                }
              }}
              placeholder="#4D7C5B (optional)"
              aria-invalid={Boolean(fieldErrors.color)}
              aria-describedby={
                fieldErrors.color ? "life-area-color-error" : undefined
              }
              className="w-40 rounded-md border border-input bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:font-sans placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            />
            {color.trim() !== "" ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setColor("");
                  if (fieldErrors.color) {
                    setFieldErrors((prev) => ({ ...prev, color: undefined }));
                  }
                }}
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Clear
              </button>
            ) : null}
          </div>

          {fieldErrors.color ? (
            <p id="life-area-color-error" className="text-xs text-destructive">
              {fieldErrors.color}
            </p>
          ) : null}
        </fieldset>

        <div className="space-y-1.5">
          <label
            htmlFor="life-area-sort-order"
            className="block text-sm font-medium text-foreground"
          >
            Sort order
          </label>
          <p className="text-xs text-muted-foreground">
            Lower numbers appear higher on the page.
          </p>
          <input
            id="life-area-sort-order"
            name="sort_order"
            type="number"
            step={1}
            value={sortOrderText}
            disabled={isSaving}
            onChange={(event) => {
              setSortOrderText(event.target.value);
              if (fieldErrors.sort_order) {
                setFieldErrors((prev) => ({ ...prev, sort_order: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.sort_order)}
            aria-describedby={
              fieldErrors.sort_order ? "life-area-sort-error" : undefined
            }
            className="w-32 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          />
          {fieldErrors.sort_order ? (
            <p id="life-area-sort-error" className="text-xs text-destructive">
              {fieldErrors.sort_order}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Saving…</span>
              </>
            ) : (
              <span>{mode === "edit" ? "Save Changes" : "Create Life Area"}</span>
            )}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
