"use client";

import { useState } from "react";
import { AlertCircle, Loader2, WifiOff } from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import type { GoalRecord } from "@/lib/goals/progress-summary";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { mapGoalError } from "@/lib/validation/goals";

interface DeleteGoalDialogProps {
  readonly open: boolean;
  readonly goal: GoalRecord | null;
  readonly onClose: () => void;
  readonly onDeleted: (goalId: string) => void;
}

type DeleteError = {
  kind: "error" | "offline";
  message: string;
} | null;

export function DeleteGoalDialog({
  open,
  goal,
  onClose,
  onDeleted,
}: DeleteGoalDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<DeleteError>(null);

  if (!goal) return null;

  async function handleConfirmDelete() {
    if (!goal) return;
    setDeleteError(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setDeleteError({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to delete this goal.",
      });
      return;
    }

    setIsDeleting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.from("goals").delete().eq("id", goal.id);

      if (error) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        setDeleteError(mapGoalError(error, "delete", online));
        setIsDeleting(false);
        return;
      }

      onDeleted(goal.id);
      onClose();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setDeleteError(mapGoalError(error, "delete", online));
      setIsDeleting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={isDeleting}
      title="Delete Goal"
      titleId="delete-goal-title"
      descriptionId="delete-goal-desc"
      maxWidthClassName="max-w-md"
    >
      <div className="space-y-4">
        <div id="delete-goal-desc" className="space-y-2 text-sm">
          <p className="text-foreground">
            Delete{" "}
            <span className="font-semibold">&ldquo;{goal.title}&rdquo;</span>?
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Linked tasks and projects will stay safe and simply be unlinked from
            this goal. Habit connections to this goal will be removed, while the
            habits themselves remain intact.
          </p>
        </div>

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
            Cancel
          </button>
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
              <span>Delete Goal</span>
            )}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
