"use client";

import { useState } from "react";
import { AlertCircle, Loader2, WifiOff } from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import type { HabitRecord } from "@/lib/habits/habit-metrics";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { mapHabitError } from "@/lib/validation/habits";

interface DeleteHabitDialogProps {
  readonly open: boolean;
  readonly habit: HabitRecord | null;
  readonly onClose: () => void;
  readonly onDeleted: (habitId: string) => void;
}

type DeleteError = {
  kind: "error" | "offline";
  message: string;
} | null;

export function DeleteHabitDialog({
  open,
  habit,
  onClose,
  onDeleted,
}: DeleteHabitDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<DeleteError>(null);

  if (!habit) return null;

  async function handleConfirmDelete() {
    if (!habit) return;
    setDeleteError(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setDeleteError({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to delete this habit.",
      });
      return;
    }

    setIsDeleting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase
        .from("habits")
        .delete()
        .eq("id", habit.id);

      if (error) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        setDeleteError(mapHabitError(error, "delete", online));
        setIsDeleting(false);
        return;
      }

      onDeleted(habit.id);
      onClose();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setDeleteError(mapHabitError(error, "delete", online));
      setIsDeleting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={isDeleting}
      title="Delete Habit"
      titleId="delete-habit-title"
      descriptionId="delete-habit-desc"
      maxWidthClassName="max-w-md"
    >
      <div className="space-y-4">
        <div id="delete-habit-desc" className="space-y-2 text-sm">
          <p className="text-foreground">
            Delete{" "}
            <span className="font-semibold">&ldquo;{habit.title}&rdquo;</span>?
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            This permanently deletes this habit, removes its goal links, and
            erases all of its check-in history. If you want to pause tracking
            while keeping your history, archive the habit instead.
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
              <span>Delete Habit</span>
            )}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
