"use client";

import { useState } from "react";
import { AlertCircle, AlertTriangle, FileText, Loader2, ShieldAlert, WifiOff } from "lucide-react";

import { ProposalCard } from "@/components/projects/SyncReviewModal";
import { ModalDialog } from "@/components/ui/ModalDialog";
import {
  DESCRIPTION_FIELD_KEY,
  buildSynthesisApplyPayload,
  countSelectedProposals,
  createInitialReviewSelections,
  type ProposalSelection,
} from "@/lib/documents/build-apply-payload";
import { mapDocumentNetworkError, parseDocumentApiError } from "@/lib/documents/client-helpers";
import {
  MAX_PROJECT_DESCRIPTION_CHARS,
  SynthesisApplyResponseSchema,
  type SynthesisApplyResponse,
  type SynthesisResponse,
} from "@/lib/documents/schemas";
import { cn } from "@/lib/utils";

interface SynthesisReviewModalProps {
  readonly projectId: string;
  readonly analysis: SynthesisResponse;
  readonly isOffline: boolean;
  readonly onClose: () => void;
  readonly onApplied: (response: SynthesisApplyResponse) => void;
  readonly onPartialApply: () => void;
}

type Banner = { readonly kind: "error" | "offline"; readonly message: string } | null;

const BUTTON_SECONDARY =
  "rounded-md border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";

/**
 * M6.2 review step for a multi-document synthesis. Nothing is written until *Apply Selected*.
 * New tasks follow their `default_selected`; the description change is always unchecked.
 */
export function SynthesisReviewModal({
  projectId,
  analysis,
  isOffline,
  onClose,
  onApplied,
  onPartialApply,
}: SynthesisReviewModalProps) {
  const [selections, setSelections] = useState<Record<string, ProposalSelection>>(() =>
    createInitialReviewSelections(analysis.proposals),
  );
  const [descriptionSelected, setDescriptionSelected] = useState(false);
  const [descriptionText, setDescriptionText] = useState(analysis.description.proposed ?? "");
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [isApplying, setIsApplying] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);
  // After any write attempt with an unknown or partial result, re-sending could duplicate tasks.
  const [locked, setLocked] = useState(false);
  const [results, setResults] = useState<SynthesisApplyResponse["results"]>([]);

  const selectedTasks = countSelectedProposals(analysis.proposals, selections);
  const selectedCount = selectedTasks + (descriptionSelected ? 1 : 0);
  const disabled = isApplying || locked;
  const proposed = analysis.description.proposed;

  function updateSelection(id: string, patch: Partial<ProposalSelection>) {
    setSelections((previous) => ({ ...previous, [id]: { ...previous[id]!, ...patch } }));
  }

  function setAll(selected: boolean) {
    setSelections((previous) =>
      Object.fromEntries(Object.entries(previous).map(([id, value]) => [id, { ...value, selected }])),
    );
  }

  async function handleApply() {
    if (disabled) return;
    setBanner(null);
    const built = buildSynthesisApplyPayload({
      projectId,
      analysis,
      selections,
      description: { selected: descriptionSelected, text: descriptionText },
    });
    if (!built.ok) {
      setFieldErrors(built.fieldErrors);
      setBanner({ kind: "error", message: built.message });
      return;
    }
    setFieldErrors({});
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setBanner({ kind: "offline", message: "You appear to be offline. Nothing was saved. Reconnect and try again." });
      return;
    }

    setIsApplying(true);
    try {
      const form = new FormData();
      form.append("payload", JSON.stringify(built.payload));
      const response = await fetch("/api/documents/apply", { method: "POST", body: form, cache: "no-store" });
      if (!response.ok) {
        const mapped = await parseDocumentApiError(response, "apply");
        const message =
          mapped.code === "stale_proposal"
            ? "The project description changed since this synthesis. Nothing was saved. Close and synthesize again."
            : mapped.message;
        if (mapped.code === "stale_proposal") setLocked(true);
        setBanner({ kind: mapped.kind, message });
        return;
      }
      const parsed = SynthesisApplyResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        setLocked(true);
        setBanner({ kind: "error", message: "The result is unknown. Close and check the project tasks before trying again." });
        onPartialApply();
        return;
      }
      if (parsed.data.ok) {
        onApplied(parsed.data);
        return;
      }
      setLocked(true);
      setResults(parsed.data.results);
      setBanner({
        kind: "error",
        message: parsed.data.applied.description_updated
          ? "The description was updated, but the new tasks could not be saved. Close and synthesize again."
          : "The new tasks could not be saved. Close and synthesize again.",
      });
      onPartialApply();
    } catch (error) {
      setLocked(true);
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapDocumentNetworkError(
        error,
        online,
        "The connection dropped, so the result is unknown. Close and check the project tasks before trying again.",
      );
      setBanner({ kind: mapped.kind, message: mapped.message });
      onPartialApply();
    } finally {
      setIsApplying(false);
    }
  }

  const resultById = new Map(results.map((result) => [result.proposal_id, result]));
  const descriptionError = fieldErrors[DESCRIPTION_FIELD_KEY] ?? null;

  return (
    <ModalDialog
      open={true}
      onClose={onClose}
      preventClose={isApplying}
      title="Review Document Synthesis"
      titleId="synthesis-review-modal-title"
      description={`${analysis.documents.length} ${analysis.documents.length === 1 ? "document" : "documents"} read together. Nothing is saved until you choose Apply Selected.`}
      descriptionId="synthesis-review-modal-description"
      maxWidthClassName="max-w-4xl"
    >
      <div className="flex max-h-[75vh] flex-col gap-4">
        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          <ul className="flex flex-wrap gap-1.5" aria-label="Documents in this synthesis">
            {analysis.documents.map((doc, index) => (
              <li
                key={`${doc.id ?? "upload"}-${index}`}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-foreground"
              >
                <FileText className="h-3 w-3" aria-hidden="true" />
                <span className="max-w-56 truncate">{doc.filename}</span>
                {doc.id === null ? <span className="text-muted-foreground">(not saved)</span> : null}
              </li>
            ))}
          </ul>

          {banner ? (
            <div
              role="alert"
              className={cn(
                "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs text-foreground",
                banner.kind === "offline" ? "border-border bg-secondary/70" : "border-destructive/30 bg-destructive/10",
              )}
            >
              {banner.kind === "offline" ? (
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : locked ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              )}
              <p>{banner.message}</p>
            </div>
          ) : null}

          {analysis.warnings.length > 0 ? (
            <div role="status" className="space-y-1 rounded-lg border border-border bg-secondary/50 px-3.5 py-3 text-xs">
              {analysis.warnings.map((warning) => (
                <p key={warning.code} className="flex items-start gap-2 text-muted-foreground">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{warning.message}</span>
                </p>
              ))}
            </div>
          ) : null}

          <section aria-labelledby="synthesis-tasks-heading" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="synthesis-tasks-heading" className="text-sm font-semibold text-foreground">
                New open tasks ({analysis.proposals.length})
              </h3>
              {analysis.proposals.length > 0 ? (
                <div className="flex gap-1.5">
                  <button type="button" disabled={disabled} onClick={() => setAll(true)} className={BUTTON_SECONDARY}>
                    Select all
                  </button>
                  <button type="button" disabled={disabled} onClick={() => setAll(false)} className={BUTTON_SECONDARY}>
                    Select none
                  </button>
                </div>
              ) : null}
            </div>
            {analysis.proposals.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-xs text-muted-foreground">
                No new open tasks found. Everything these documents ask for is already in this project.
              </p>
            ) : (
              <div className="space-y-2.5">
                {analysis.proposals.map((proposal) => (
                  <ProposalCard
                    key={proposal.proposal_id}
                    proposal={proposal}
                    selection={selections[proposal.proposal_id] ?? { selected: false }}
                    fieldError={fieldErrors[proposal.proposal_id] ?? null}
                    applyResult={resultById.get(proposal.proposal_id) ?? null}
                    disabled={disabled}
                    onChange={(patch) => updateSelection(proposal.proposal_id, patch)}
                  />
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="synthesis-description-heading" className="space-y-2.5 border-t border-border pt-4">
            <h3 id="synthesis-description-heading" className="text-sm font-semibold text-foreground">
              Project description
            </h3>
            <div className="rounded-lg border border-border bg-secondary/40 px-3.5 py-3 text-xs">
              <p className="font-medium text-muted-foreground">Current</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-foreground">
                {analysis.description.current ?? "No description yet."}
              </p>
            </div>
            {proposed === null ? (
              <p className="text-xs text-muted-foreground">The AI suggested no change to the description.</p>
            ) : (
              <div
                className={cn(
                  "space-y-2 rounded-lg border p-3.5",
                  descriptionError ? "border-destructive/45 bg-destructive/5" : descriptionSelected ? "border-primary/40" : "border-border",
                )}
              >
                <label className="flex cursor-pointer items-start gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={descriptionSelected}
                    disabled={disabled}
                    onChange={(event) => setDescriptionSelected(event.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                  <span>Replace the project description with this text</span>
                </label>
                <label htmlFor="synthesis-description-text" className="sr-only">
                  Proposed project description
                </label>
                <textarea
                  id="synthesis-description-text"
                  value={descriptionText}
                  disabled={disabled}
                  rows={5}
                  maxLength={MAX_PROJECT_DESCRIPTION_CHARS * 2}
                  aria-invalid={descriptionError ? true : undefined}
                  aria-describedby={descriptionError ? "synthesis-description-error" : undefined}
                  onChange={(event) => setDescriptionText(event.target.value)}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-2 text-xs leading-relaxed text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
                />
                {descriptionError ? (
                  <p id="synthesis-description-error" className="text-xs text-destructive">
                    {descriptionError}
                  </p>
                ) : null}
              </div>
            )}
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">{selectedCount} selected</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} disabled={isApplying} className={BUTTON_SECONDARY}>
              {locked ? "Close" : "Cancel"}
            </button>
            {!locked ? (
              <button
                type="button"
                disabled={disabled || isOffline || selectedCount === 0}
                onClick={() => void handleApply()}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Applying…</span>
                  </>
                ) : (
                  <span>Apply Selected ({selectedCount})</span>
                )}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
