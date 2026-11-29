"use client";

import { useState } from "react";
import { AlertCircle, Loader2, ShieldAlert, WifiOff } from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import type { LifeAreaRecord } from "@/lib/goals/progress-summary";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { mapLifeAreaError } from "@/lib/validation/life-areas";

interface DeleteLifeAreaDialogProps {
  readonly open: boolean;
  readonly area: LifeAreaRecord | null;
  readonly goalCount: number;
  readonly onClose: () => void;
  readonly onDeleted: (areaId: string) => void;
}

type DeleteError = {
  kind: "error" | "offline";
  message: string;
} | null;

export function DeleteLifeAreaDialog({
  open,
  area,
  goalCount,
  onClose,
  onDeleted,
}: DeleteLifeAreaDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<DeleteError>(null);

  if (!area) return null;

  const hasGoals = goalCount > 0;

  async function handleConfirmDelete() {
    if (!area || hasGoals) return;
    setDeleteError(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setDeleteError({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to delete this life area.",
      });
      return;
    }

    setIsDeleting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase
        .from("life_areas")
        .delete()
        .eq("id", area.id);

      if (error) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        setDeleteError(mapLifeAreaError(error, "delete", online));
        setIsDeleting(false);
        return;
      }

      onDeleted(area.id);
      onClose();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setDeleteError(mapLifeAreaError(error, "delete", online));
      setIsDeleting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={isDeleting}
      title={hasGoals ? "Cannot Delete Life Area" : "Delete Life Area"}
      titleId="delete-life-area-title"
      descriptionId="delete-life-area-desc"
      maxWidthClassName="max-w-md"
    >
      <div className="space-y-4">
        {hasGoals ? (
          <div className="flex items-start gap-3 rounded-lg border border-border bg-secondary/60 px-4 py-3.5 text-sm text-foreground">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div id="delete-life-area-desc" className="space-y-1.5">
              <p className="font-medium">
                &ldquo;{area.name}&rdquo; still has {goalCount}{" "}
                {goalCount === 1 ? "goal" : "goals"}.
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Every goal must belong to a life area. Move{" "}
                {goalCount === 1 ? "this goal" : "these goals"} to another life
                area or delete {goalCount === 1 ? "it" : "them"} first, then try
                again.
              </p>
            </div>
          </div>
        ) : (
          <div id="delete-life-area-desc" className="space-y-2 text-sm">
            <p className="text-foreground">
              Delete{" "}
              <span className="font-semibold">&ldquo;{area.name}&rdquo;</span>?
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              This permanently removes the life area. Any projects tagged with
              this life area will stay intact and simply become unassigned.
            </p>
          </div>
        )}

        {deleteError ? (
          <div
            role="alert"
            className={cn(
              "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm",
              deleteError.kind === "offline"
                ? "border-border bg-secondary/70 text-foreground"
                : "border-destructive/30 bg-destructive/10 text-foreground",
            )}
          >
            {deleteError.kind === "offline" ? (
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
            <p>{deleteError.message}</p>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
          >
            {hasGoals ? "Close" : "Cancel"}
          </button>
          {!hasGoals ? (
            <button
              type="button"
              onClick={() => void handleConfirmDelete()}
              disabled={isDeleting}
              className="inline-flex items-center gap-2 rounded-md bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Deleting…</span>
                </>
              ) : (
                <span>Delete Life Area</span>
              )}
            </button>
          ) : null}
        </div>
      </div>
    </ModalDialog>
  );
}
