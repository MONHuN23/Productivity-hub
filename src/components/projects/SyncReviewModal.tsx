"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  WifiOff,
} from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import {
  PROPOSAL_TITLE_MAX_CODE_POINTS,
  buildApplyPayload,
  countSelectedProposals,
  createInitialReviewSelections,
  formatApplySummary,
  groupProposalsBySection,
  type ConflictChoice,
  type MissingChoice,
  type ProposalSelection,
  type TaskPriorityValue,
} from "@/lib/documents/build-apply-payload";
import {
  formatFileSize,
  formatSyncTaskStatusLabel,
  formatSyncedAtDisplay,
  mapApplyResultError,
  mapDocumentNetworkError,
  parseDocumentApiError,
} from "@/lib/documents/client-helpers";
import {
  AnalyzeResponseSchema,
  ApplyResponseSchema,
  type AnalyzeResponse,
  type ApplyResponse,
  type ProposalWire,
} from "@/lib/documents/schemas";
import { formatLocalDateDisplay } from "@/lib/goals/progress-summary";
import { isLocalDate } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";

interface SyncReviewModalProps {
  readonly open: boolean;
  readonly projectId: string;
  readonly file: File;
  readonly analysis: AnalyzeResponse;
  readonly timezone: string;
  readonly isOffline: boolean;
  readonly onClose: () => void;
  readonly onAnalysisUpdated: (nextAnalysis: AnalyzeResponse) => void;
  readonly onApplied: (response: ApplyResponse) => void;
  readonly onPartialApply: () => void;
}

type ModalErrorBanner =
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

export function SyncReviewModal({
  open,
  projectId,
  file,
  analysis,
  timezone,
  isOffline,
  onClose,
  onAnalysisUpdated,
  onApplied,
  onPartialApply,
}: SyncReviewModalProps) {
  const [prevAnalysis, setPrevAnalysis] = useState<AnalyzeResponse>(analysis);
  const [selections, setSelections] = useState<
    Record<string, ProposalSelection>
  >(() => createInitialReviewSelections(analysis.proposals));
  const [fieldErrors, setFieldErrors] = useState<
    Readonly<Record<string, string>>
  >({});
  const [isApplying, setIsApplying] = useState(false);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<ModalErrorBanner | null>(null);
  const [staleProposal, setStaleProposal] = useState(false);
  // True when a request was sent but its outcome is unknown (network error, 5xx,
  // unreadable response): some writes may have happened, so never resend.
  const [outcomeUncertain, setOutcomeUncertain] = useState(false);
  const applyInFlight = useRef(false);
  const [partialFailure, setPartialFailure] = useState<ApplyResponse | null>(
    null,
  );

  if (prevAnalysis !== analysis) {
    setPrevAnalysis(analysis);
    setSelections(createInitialReviewSelections(analysis.proposals));
    setFieldErrors({});
    setErrorBanner(null);
    setStaleProposal(false);
    setOutcomeUncertain(false);
    setPartialFailure(null);
  }

  const sections = useMemo(
    () => groupProposalsBySection(analysis.proposals),
    [analysis.proposals],
  );

  const selectedCount = useMemo(
    () => countSelectedProposals(analysis.proposals, selections),
    [analysis.proposals, selections],
  );

  const partialResultsById = useMemo(() => {
    const map = new Map<
      string,
      ApplyResponse["results"][number]
    >();
    if (!partialFailure) return map;
    for (const row of partialFailure.results) {
      map.set(row.proposal_id, row);
    }
    return map;
  }, [partialFailure]);

  const failedRows = useMemo(() => {
    if (!partialFailure) return [];
    const proposalsById = new Map(
      analysis.proposals.map((proposal) => [proposal.proposal_id, proposal]),
    );
    return partialFailure.results
      .filter((row) => !row.ok)
      .map((row) => {
        const proposal = proposalsById.get(row.proposal_id);
        const label =
          proposal === undefined
            ? row.proposal_id
            : proposal.kind === "CREATE" || proposal.kind === "AMBIGUOUS"
              ? (selections[row.proposal_id]?.title ?? proposal.title)
              : proposal.task_title;
        return {
          proposalId: row.proposal_id,
          label,
          reason: mapApplyResultError(row.error_code ?? "db_error"),
        };
      });
  }, [analysis.proposals, partialFailure, selections]);

  const isBusy = isApplying || isReanalyzing;
  const isApplyLocked =
    isBusy || staleProposal || outcomeUncertain || partialFailure !== null;

  function updateSelection(
    proposalId: string,
    patch: Partial<ProposalSelection>,
  ) {
    setSelections((prev) => {
      const current = prev[proposalId] ?? { selected: false };
      return {
        ...prev,
        [proposalId]: { ...current, ...patch },
      };
    });
    if (fieldErrors[proposalId]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[proposalId];
        return next;
      });
    }
  }

  function setSectionSelection(
    proposals: readonly ProposalWire[],
    selected: boolean,
  ) {
    setSelections((prev) => {
      const next = { ...prev };
      for (const proposal of proposals) {
        const current = next[proposal.proposal_id] ?? { selected: false };
        next[proposal.proposal_id] = { ...current, selected };
      }
      return next;
    });
  }

  async function handleReanalyze(force: boolean) {
    if (isBusy) return;
    setErrorBanner(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setErrorBanner({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to re-analyze this document.",
      });
      return;
    }

    setIsReanalyzing(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("project_id", projectId);
      formData.append("ai_disclosure_ack", "true");
      if (force) {
        formData.append("force", "true");
      }

      const response = await fetch("/api/documents/analyze", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

      if (!response.ok) {
        const mapped = await parseDocumentApiError(response, "analyze");
        setErrorBanner({ kind: mapped.kind, message: mapped.message });
        setIsReanalyzing(false);
        return;
      }

      const rawJson: unknown = await response.json();
      const parsed = AnalyzeResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        setErrorBanner({
          kind: "error",
          message:
            "Received an unexpected response from the server. Please try analyzing again.",
        });
        setIsReanalyzing(false);
        return;
      }

      setIsReanalyzing(false);
      onAnalysisUpdated(parsed.data);
    } catch (error) {
      const online =
        typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapDocumentNetworkError(
        error,
        online,
        "Could not re-analyze this document right now. Please try again.",
      );
      setErrorBanner({ kind: mapped.kind, message: mapped.message });
      setIsReanalyzing(false);
    }
  }

  async function handleApply() {
    // Safety invariant: never resend after a partial failure or stale_proposal.
    if (isApplyLocked || applyInFlight.current) return;
    setErrorBanner(null);
    setFieldErrors({});

    const built = buildApplyPayload({ projectId, analysis, selections });
    if (!built.ok) {
      setFieldErrors(built.fieldErrors);
      setErrorBanner({ kind: "error", message: built.message });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setErrorBanner({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to apply changes.",
      });
      return;
    }

    applyInFlight.current = true;
    setIsApplying(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("payload", JSON.stringify(built.payload));

      const response = await fetch("/api/documents/apply", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

      if (!response.ok) {
        const mapped = await parseDocumentApiError(response, "apply");
        if (response.status === 409 || mapped.code === "stale_proposal") {
          setStaleProposal(true);
        } else if (response.status >= 500) {
          setOutcomeUncertain(true);
        }
        setErrorBanner({ kind: mapped.kind, message: mapped.message });
        setIsApplying(false);
        return;
      }

      const rawJson: unknown = await response.json();
      const parsed = ApplyResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        setErrorBanner({
          kind: "error",
          message:
            "Received an unexpected response after applying. Reload the project to check your tasks, then re-analyze before applying again.",
        });
        setOutcomeUncertain(true);
        setIsApplying(false);
        return;
      }

      setIsApplying(false);

      if (!parsed.data.ok) {
        setPartialFailure(parsed.data);
        onPartialApply();
        return;
      }

      onApplied(parsed.data);
    } catch (error) {
      const online =
        typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapDocumentNetworkError(
        error,
        online,
        "Could not apply the selected sync changes right now. Please try again.",
      );
      setErrorBanner({ kind: mapped.kind, message: mapped.message });
      setOutcomeUncertain(true);
      setIsApplying(false);
    } finally {
      applyInFlight.current = false;
    }
  }

  const showOfflineAlert = isOffline || errorBanner?.kind === "offline";
  const doc = analysis.document;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={isBusy}
      title="Review Document Sync"
      titleId="sync-review-modal-title"
      description={`${doc.filename} · ${doc.file_type.toUpperCase()} · ${formatFileSize(doc.size_bytes)}${doc.page_count !== null ? ` · ${doc.page_count} ${doc.page_count === 1 ? "page" : "pages"}` : ""}`}
      descriptionId="sync-review-modal-description"
      maxWidthClassName="max-w-4xl"
    >
      <div className="flex max-h-[75vh] flex-col gap-4">
        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {showOfflineAlert ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-border bg-secondary/70 px-3.5 py-3 text-xs text-foreground"
            >
              <WifiOff
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">No internet connection</p>
                <p className="mt-0.5 text-muted-foreground">
                  {errorBanner?.kind === "offline"
                    ? errorBanner.message
                    : "You are currently offline. Reconnect before analyzing or applying changes."}
                </p>
              </div>
            </div>
          ) : null}

          {errorBanner?.kind === "error" ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-foreground"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">
                  {staleProposal
                    ? "Document changed — analyze again"
                    : outcomeUncertain
                      ? "Result unknown — analyze again"
                      : "Action could not be completed"}
                </p>
                <p className="text-muted-foreground">{errorBanner.message}</p>
              </div>
            </div>
          ) : null}

          {partialFailure ? (
            <div
              role="alert"
              className="space-y-2.5 rounded-lg border border-destructive/35 bg-destructive/10 px-4 py-3.5 text-xs text-foreground"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Some changes could not be applied
                  </p>
                  <p className="text-muted-foreground">
                    {formatApplySummary(partialFailure.applied)} The document
                    snapshot was not finalized. Re-analyze the document before
                    applying again so completed items are not duplicated.
                  </p>
                </div>
              </div>

              {failedRows.length > 0 ? (
                <ul className="space-y-1.5 border-t border-destructive/20 pt-2.5">
                  {failedRows.map((row) => (
                    <li
                      key={row.proposalId}
                      className="flex flex-col gap-0.5 rounded-md bg-background/80 px-2.5 py-2"
                    >
                      <span className="font-medium text-foreground">
                        {row.label}
                      </span>
                      <span className="text-muted-foreground">{row.reason}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {analysis.status === "unchanged" ? (
            <div className="rounded-xl border border-border bg-secondary/40 px-6 py-8 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold tracking-tight text-foreground">
                No changes since last sync (0 AI calls)
              </h3>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted-foreground">
                This file matches the exact snapshot from your last sync
                {doc.last_synced_at
                  ? ` (${formatSyncedAtDisplay(doc.last_synced_at, timezone)})`
                  : ""}
                . No AI tokens were used. You can still run a fresh analysis if
                you want to re-check against your current app tasks.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-border bg-secondary/35 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {analysis.stats.items_found}{" "}
                        {analysis.stats.items_found === 1 ? "item" : "items"}{" "}
                        found
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {analysis.stats.ai_calls === 1
                        ? "1 AI call"
                        : "0 AI calls"}
                    </span>
                    {analysis.stats.noop_in_sync > 0 ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{analysis.stats.noop_in_sync} already in sync</span>
                      </>
                    ) : null}
                    {analysis.stats.noop_app_ahead > 0 ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{analysis.stats.noop_app_ahead} app ahead</span>
                      </>
                    ) : null}
                    {analysis.stats.noop_archived > 0 ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {analysis.stats.noop_archived} archived skipped
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>

                {analysis.summary ? (
                  <p className="mt-2 leading-relaxed text-foreground">
                    {analysis.summary}
                  </p>
                ) : null}
              </div>

              {analysis.ai_warning ? (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-xs text-foreground"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <p className="font-semibold">AI analysis degraded</p>
                    <p className="text-muted-foreground">
                      {analysis.ai_warning}
                    </p>
                  </div>
                </div>
              ) : null}

              {analysis.warnings.length > 0 ? (
                <div
                  role="status"
                  className="space-y-1.5 rounded-lg border border-border bg-secondary/50 px-3.5 py-3 text-xs text-foreground"
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Info
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>Document notes</span>
                  </div>
                  <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                    {analysis.warnings.map((warning, index) => (
                      <li key={`${warning.code}-${index}`}>{warning.message}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {sections.length === 0 ? (
                <div className="rounded-xl border border-border bg-card px-6 py-8 text-center">
                  <CheckCircle2
                    className="mx-auto h-7 w-7 text-foreground"
                    aria-hidden="true"
                  />
                  <h3 className="mt-3 text-sm font-semibold text-foreground">
                    Everything is already in sync
                  </h3>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
                    No task changes are needed from this upload. Click Apply
                    Selected below to save this document snapshot so future
                    exports and sync checks stay up to date.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {sections.map((section) => {
                    const sectionSelectedCount = countSelectedProposals(
                      section.proposals,
                      selections,
                    );

                    return (
                      <section
                        key={section.key}
                        aria-labelledby={`sync-section-${section.key}`}
                        className="space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <h3
                                id={`sync-section-${section.key}`}
                                className="text-sm font-semibold text-foreground"
                              >
                                {section.title}
                              </h3>
                              <span
                                className={cn(
                                  "rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums",
                                  section.safetyCritical
                                    ? "border-amber-500/40 bg-amber-500/10 text-foreground"
                                    : "border-border bg-secondary text-muted-foreground",
                                )}
                              >
                                {sectionSelectedCount} /{" "}
                                {section.proposals.length} selected
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {section.description}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {!section.safetyCritical ? (
                              <button
                                type="button"
                                disabled={isApplyLocked}
                                onClick={() =>
                                  setSectionSelection(section.proposals, true)
                                }
                                className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Select all
                              </button>
                            ) : null}
                            {sectionSelectedCount > 0 ? (
                              <button
                                type="button"
                                disabled={isApplyLocked}
                                onClick={() =>
                                  setSectionSelection(section.proposals, false)
                                }
                                className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Clear
                              </button>
                            ) : null}
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          {section.proposals.map((proposal) => (
                            <ProposalCard
                              key={proposal.proposal_id}
                              proposal={proposal}
                              selection={
                                selections[proposal.proposal_id] ?? {
                                  selected: false,
                                }
                              }
                              fieldError={
                                fieldErrors[proposal.proposal_id] ?? null
                              }
                              applyResult={
                                partialResultsById.get(proposal.proposal_id) ??
                                null
                              }
                              disabled={isApplyLocked}
                              onChange={(patch) =>
                                updateSelection(proposal.proposal_id, patch)
                              }
                            />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">
            {analysis.status === "unchanged"
              ? "0 changes queued"
              : `${selectedCount} of ${analysis.proposals.length} ${
                  analysis.proposals.length === 1 ? "proposal" : "proposals"
                } selected`}
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="rounded-md border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              {analysis.status === "unchanged" ||
              staleProposal ||
              outcomeUncertain ||
              partialFailure
                ? "Close"
                : "Cancel"}
            </button>

            {analysis.status === "unchanged" ? (
              <button
                type="button"
                disabled={isBusy || isOffline}
                onClick={() => void handleReanalyze(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isReanalyzing ? (
                  <>
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Re-analyzing…</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Re-analyze anyway</span>
                  </>
                )}
              </button>
            ) : staleProposal || outcomeUncertain || partialFailure !== null ? (
              <button
                type="button"
                disabled={isBusy || isOffline}
                onClick={() => void handleReanalyze(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isReanalyzing ? (
                  <>
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Re-analyzing…</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Re-analyze Document</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={isApplyLocked || isOffline}
                onClick={() => void handleApply()}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isApplying ? (
                  <>
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Applying…</span>
                  </>
                ) : (
                  <span>
                    Apply Selected ({selectedCount})
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}

interface ProposalCardProps {
  readonly proposal: ProposalWire;
  readonly selection: ProposalSelection;
  readonly fieldError: string | null;
  readonly applyResult: ApplyResponse["results"][number] | null;
  readonly disabled: boolean;
  readonly onChange: (patch: Partial<ProposalSelection>) => void;
}

export function ProposalCard({
  proposal,
  selection,
  fieldError,
  applyResult,
  disabled,
  onChange,
}: ProposalCardProps) {
  const checkboxId = `proposal-check-${proposal.proposal_id}`;
  const titleInputId = `proposal-title-${proposal.proposal_id}`;
  const prioritySelectId = `proposal-priority-${proposal.proposal_id}`;
  const errorId = `proposal-error-${proposal.proposal_id}`;

  const confidencePercent = Math.round(proposal.confidence * 100);
  const checkboxLabel =
    proposal.kind === "CREATE"
      ? `Select new task ${selection.title ?? proposal.title}`
      : proposal.kind === "AMBIGUOUS"
        ? `Create ambiguous item ${selection.title ?? proposal.title} as a new task`
        : proposal.kind === "CONFLICT"
          ? `Apply conflict resolution for ${proposal.task_title}`
          : proposal.kind === "MISSING_FROM_DOC"
            ? `Apply missing document action for ${proposal.task_title}`
            : `Select ${proposal.kind.toLowerCase()} for ${proposal.task_title}`;

  const conflictChoice: ConflictChoice = selection.conflictChoice ?? "keep_app";
  const missingChoice: MissingChoice =
    selection.missingChoice ?? "keep_detached";

  return (
    <div
      className={cn(
        "rounded-lg border p-3.5 transition-colors",
        fieldError || (applyResult && !applyResult.ok)
          ? "border-destructive/45 bg-destructive/5"
          : selection.selected
            ? "border-primary/40 bg-card"
            : "border-border bg-card/70",
      )}
    >
      <div className="flex items-start gap-3">
        <input
          id={checkboxId}
          type="checkbox"
          checked={selection.selected}
          disabled={disabled}
          onChange={(event) => onChange({ selected: event.target.checked })}
          aria-label={checkboxLabel}
          className="mt-1 h-4 w-4 shrink-0 rounded border-input accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
        />

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 font-medium text-foreground">
              {proposal.origin === "ai" ? (
                <Sparkles className="h-3 w-3" aria-hidden="true" />
              ) : null}
              <span>{proposal.origin === "ai" ? "AI" : "Checkbox"}</span>
            </span>

            <span className="rounded-full border border-border bg-background px-2 py-0.5 tabular-nums text-muted-foreground">
              {confidencePercent}% confidence
            </span>

            {proposal.match ? (
              <span className="rounded-full border border-border bg-background px-2 py-0.5 text-muted-foreground">
                {proposal.match.type === "exact"
                  ? "Exact match"
                  : `Fuzzy match (${Math.round(proposal.match.score * 100)}%)`}
              </span>
            ) : null}

            {applyResult ? (
              applyResult.ok ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-medium text-foreground">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>Applied</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 font-medium text-destructive">
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  <span>Failed</span>
                </span>
              )
            ) : null}
          </div>

          {proposal.kind === "CREATE" || proposal.kind === "AMBIGUOUS" ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <div className="sm:col-span-9">
                  <label
                    htmlFor={titleInputId}
                    className="mb-1 block text-[11px] font-medium text-muted-foreground"
                  >
                    Task title
                  </label>
                  <input
                    id={titleInputId}
                    type="text"
                    value={selection.title ?? proposal.title}
                    disabled={disabled}
                    maxLength={PROPOSAL_TITLE_MAX_CODE_POINTS * 2}
                    aria-invalid={fieldError ? true : undefined}
                    aria-describedby={fieldError ? errorId : undefined}
                    onChange={(event) => onChange({ title: event.target.value })}
                    className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor={prioritySelectId}
                    className="mb-1 block text-[11px] font-medium text-muted-foreground"
                  >
                    Priority
                  </label>
                  <select
                    id={prioritySelectId}
                    value={selection.priority ?? proposal.priority}
                    disabled={disabled}
                    onChange={(event) =>
                      onChange({
                        priority: event.target.value as TaskPriorityValue,
                      })
                    }
                    className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span className="rounded-md border border-border bg-secondary/60 px-2 py-0.5 text-foreground">
                  Status: {formatSyncTaskStatusLabel(proposal.status)}
                </span>
                {proposal.milestone_label ? (
                  <span className="rounded-md border border-border bg-background px-2 py-0.5">
                    Milestone: {proposal.milestone_label}
                  </span>
                ) : null}
                {proposal.due_date ? (
                  <span className="rounded-md border border-border bg-background px-2 py-0.5">
                    Due:{" "}
                    {isLocalDate(proposal.due_date)
                      ? formatLocalDateDisplay(proposal.due_date)
                      : proposal.due_date}
                  </span>
                ) : null}
              </div>

              {proposal.kind === "AMBIGUOUS" ? (
                <div className="space-y-1 rounded-md border border-border bg-secondary/40 px-3 py-2 text-xs">
                  <p className="font-medium text-foreground">
                    Possible existing matches (leave unchecked to skip, or check
                    to create as a new task):
                  </p>
                  <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                    {proposal.candidates.map((candidate) => (
                      <li key={candidate.task_id}>
                        <span className="text-foreground">
                          {candidate.task_title}
                        </span>{" "}
                        ({Math.round(candidate.score * 100)}% match)
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {proposal.kind === "COMPLETE" || proposal.kind === "UPDATE" ? (
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">
                {proposal.task_title}
              </p>
              <div className="inline-flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded-md border border-border bg-secondary px-2 py-0.5 text-muted-foreground">
                  {formatSyncTaskStatusLabel(proposal.app_status)}
                </span>
                <ArrowRight
                  className="h-3.5 w-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 font-medium text-foreground">
                  {formatSyncTaskStatusLabel(proposal.to_status)}
                </span>
              </div>
            </div>
          ) : null}

          {proposal.kind === "CONFLICT" ? (
            <div className="space-y-2.5">
              <p className="text-sm font-medium text-foreground">
                {proposal.task_title}
              </p>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md border border-border bg-secondary px-2 py-0.5 text-foreground">
                  App: {formatSyncTaskStatusLabel(proposal.app_status)}
                </span>
                <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-foreground">
                  Doc: {formatSyncTaskStatusLabel(proposal.doc_status)}
                </span>
                <span className="rounded-md border border-border bg-background px-2 py-0.5 text-muted-foreground">
                  Last synced:{" "}
                  {proposal.base_status
                    ? formatSyncTaskStatusLabel(proposal.base_status)
                    : "None"}
                </span>
              </div>

              <fieldset className="flex flex-wrap items-center gap-2">
                <legend className="sr-only">
                  Choose conflict resolution for {proposal.task_title}
                </legend>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={conflictChoice === "keep_app"}
                  onClick={() => onChange({ conflictChoice: "keep_app" })}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
                    conflictChoice === "keep_app"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-accent",
                  )}
                >
                  Keep App
                </button>
                <button
                  type="button"
                  disabled={disabled || proposal.app_status === "archived"}
                  aria-pressed={conflictChoice === "use_doc"}
                  onClick={() => onChange({ conflictChoice: "use_doc" })}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
                    conflictChoice === "use_doc"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-accent",
                  )}
                >
                  Use Doc
                </button>
                <span className="text-[11px] text-muted-foreground">
                  {conflictChoice === "keep_app"
                    ? "Keeps app status and marks the document change as acknowledged."
                    : `Updates app task to ${formatSyncTaskStatusLabel(proposal.doc_status)}.`}
                  {!selection.selected ? " Check box to apply." : ""}
                </span>
              </fieldset>
            </div>
          ) : null}

          {proposal.kind === "MISSING_FROM_DOC" ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-foreground">
                  {proposal.task_title}
                </p>
                <span className="rounded-md border border-border bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                  App: {formatSyncTaskStatusLabel(proposal.app_status)}
                </span>
              </div>

              <fieldset className="flex flex-wrap items-center gap-2">
                <legend className="sr-only">
                  Choose action for missing task {proposal.task_title}
                </legend>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={missingChoice === "keep_detached"}
                  onClick={() => onChange({ missingChoice: "keep_detached" })}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
                    missingChoice === "keep_detached"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-accent",
                  )}
                >
                  Keep Detached
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={missingChoice === "archive"}
                  onClick={() => onChange({ missingChoice: "archive" })}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
                    missingChoice === "archive"
                      ? "border-destructive bg-destructive text-destructive-foreground"
                      : "border-border bg-background text-destructive hover:bg-destructive/10",
                  )}
                >
                  Archive
                </button>
                <span className="text-[11px] text-muted-foreground">
                  {missingChoice === "keep_detached"
                    ? "Keeps task in this project and removes its document link."
                    : "Marks task as archived (history kept; never deleted)."}
                  {!selection.selected ? " Check box to apply." : ""}
                </span>
              </fieldset>
            </div>
          ) : null}

          {proposal.evidence_quote !== null ||
          proposal.source_location !== null ? (
            <div className="space-y-1 rounded-md border border-border/80 bg-muted/40 px-3 py-2 text-xs">
              {proposal.source_location !== null ? (
                <p className="text-[11px] font-medium text-muted-foreground">
                  Source: {proposal.source_location}
                </p>
              ) : null}
              {proposal.evidence_quote !== null ? (
                <blockquote className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-foreground">
                  {proposal.evidence_quote}
                </blockquote>
              ) : null}
            </div>
          ) : null}

          {fieldError ? (
            <p id={errorId} role="alert" className="text-xs text-destructive">
              {fieldError}
            </p>
          ) : null}

          {applyResult && !applyResult.ok ? (
            <p role="alert" className="text-xs text-destructive">
              {mapApplyResultError(applyResult.error_code ?? "db_error")}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
