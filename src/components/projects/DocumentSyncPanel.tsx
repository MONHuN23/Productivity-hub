"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  WifiOff,
  X,
} from "lucide-react";

import { SynthesisReviewModal } from "@/components/projects/SynthesisReviewModal";
import { SyncReviewModal } from "@/components/projects/SyncReviewModal";
import { formatApplySummary } from "@/lib/documents/build-apply-payload";
import {
  AI_DISCLOSURE_STORAGE_KEY,
  formatFileSize,
  formatSyncedAtDisplay,
  mapDocumentNetworkError,
  normalizeProjectDocumentRecord,
  parseContentDispositionFilename,
  parseDocumentApiError,
  validateSelectedDocumentFile,
  type ProjectDocumentRecord,
} from "@/lib/documents/client-helpers";
import {
  AnalyzeResponseSchema,
  MAX_REQUEST_BYTES,
  MAX_SYNTHESIS_DOCUMENTS,
  SynthesisResponseSchema,
  type AnalyzeResponse,
  type ApplyResponse,
  type SynthesisApplyResponse,
  type SynthesisResponse,
} from "@/lib/documents/schemas";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface DocumentSyncPanelProps {
  readonly projectId: string;
  readonly timezone: string;
  readonly isOffline: boolean;
  readonly onProjectTasksChanged: () => void;
}

type PanelFeedback =
  | { readonly kind: "idle" }
  | { readonly kind: "success"; readonly message: string }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface ExportNotice {
  readonly filename: string;
  readonly syncedAt: string | null;
}

const DOCUMENT_SELECT_COLUMNS =
  "id, project_id, filename, file_type, last_synced_at, last_summary, updated_at";

const disclosureListeners = new Set<() => void>();

function subscribeDisclosureAck(listener: () => void): () => void {
  disclosureListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === AI_DISCLOSURE_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    disclosureListeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function getDisclosureAckSnapshot(): boolean {
  try {
    return window.localStorage.getItem(AI_DISCLOSURE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function getDisclosureAckServerSnapshot(): boolean {
  return false;
}

function writeDisclosureAck(acked: boolean): void {
  try {
    if (acked) {
      window.localStorage.setItem(AI_DISCLOSURE_STORAGE_KEY, "true");
    } else {
      window.localStorage.removeItem(AI_DISCLOSURE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage write errors (private browsing / restricted storage).
  }
  for (const listener of disclosureListeners) {
    listener();
  }
}

async function fetchProjectDocuments(
  projectId: string,
): Promise<
  | { readonly ok: true; readonly records: ProjectDocumentRecord[] }
  | {
      readonly ok: false;
      readonly kind: "error" | "offline";
      readonly message: string;
    }
> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      ok: false,
      kind: "offline",
      message: "You appear to be offline. Reconnect to load synced documents.",
    };
  }

  try {
    const supabase = createBrowserSupabaseClient();
    const { data, error } = await supabase
      .from("project_documents")
      .select(DOCUMENT_SELECT_COLUMNS)
      .eq("project_id", projectId)
      .order("last_synced_at", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false });

    if (error) {
      const online =
        typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapDocumentNetworkError(
        error,
        online,
        "We could not load synced documents right now. Please try again.",
      );
      return { ok: false, kind: mapped.kind, message: mapped.message };
    }

    return {
      ok: true,
      records: (data ?? []).map(normalizeProjectDocumentRecord),
    };
  } catch (error) {
    const online = typeof navigator === "undefined" ? true : navigator.onLine;
    const mapped = mapDocumentNetworkError(
      error,
      online,
      "We could not load synced documents right now. Please try again.",
    );
    return { ok: false, kind: mapped.kind, message: mapped.message };
  }
}

/** `projects.description` (M6.2), `undefined` when it could not be loaded (the block is hidden). */
async function fetchProjectDescription(projectId: string): Promise<string | null | undefined> {
  try {
    const { data, error } = await createBrowserSupabaseClient()
      .from("projects")
      .select("description")
      .eq("id", projectId)
      .maybeSingle();
    return error || !data ? undefined : data.description;
  } catch {
    return undefined;
  }
}

export function DocumentSyncPanel({
  projectId,
  timezone,
  isOffline,
  onProjectTasksChanged,
}: DocumentSyncPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const synthesisInputRef = useRef<HTMLInputElement>(null);

  const [documents, setDocuments] = useState<ProjectDocumentRecord[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState<
    { readonly kind: "error" | "offline"; readonly message: string } | null
  >(null);

  const storedDisclosureAck = useSyncExternalStore(
    subscribeDisclosureAck,
    getDisclosureAckSnapshot,
    getDisclosureAckServerSnapshot,
  );
  const [fallbackDisclosureAck, setFallbackDisclosureAck] = useState(false);
  const disclosureAcked = storedDisclosureAck || fallbackDisclosureAck;
  const [showDisclosureDetails, setShowDisclosureDetails] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [resyncTargetName, setResyncTargetName] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [exportingDocId, setExportingDocId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<PanelFeedback>({ kind: "idle" });
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const [reviewSession, setReviewSession] = useState<{
    readonly file: File;
    readonly analysis: AnalyzeResponse;
  } | null>(null);

  const [projectDescription, setProjectDescription] = useState<string | null | undefined>(undefined);
  const [synthesisDocIds, setSynthesisDocIds] = useState<string[]>([]);
  const [synthesisFiles, setSynthesisFiles] = useState<File[]>([]);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [synthesisSession, setSynthesisSession] = useState<SynthesisResponse | null>(null);
  const synthesisCount = synthesisDocIds.length + synthesisFiles.length;

  useEffect(() => {
    let cancelled = false;
    void fetchProjectDescription(projectId).then((description) => {
      if (!cancelled) setProjectDescription(description);
    });
    void fetchProjectDocuments(projectId).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setDocuments(result.records);
        setDocsError(null);
      } else {
        setDocsError({ kind: result.kind, message: result.message });
      }
      setDocsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  async function loadDocuments() {
    setDocsLoading(true);
    setDocsError(null);
    const result = await fetchProjectDocuments(projectId);
    if (result.ok) {
      setDocuments(result.records);
      setDocsError(null);
      // Drop selections of documents that no longer exist.
      setSynthesisDocIds((ids) => ids.filter((id) => result.records.some((doc) => doc.id === id)));
    } else {
      setDocsError({ kind: result.kind, message: result.message });
    }
    setDocsLoading(false);
    setProjectDescription(await fetchProjectDescription(projectId));
  }

  function toggleSynthesisDoc(id: string, checked: boolean) {
    setSynthesisDocIds((ids) => (checked ? [...ids, id] : ids.filter((other) => other !== id)));
  }

  function handleSynthesisFiles(list: FileList | null) {
    setFeedback({ kind: "idle" });
    const incoming = Array.from(list ?? []);
    for (const file of incoming) {
      const check = validateSelectedDocumentFile(file);
      if (!check.ok) {
        setFeedback({ kind: "error", message: `${file.name}: ${check.message}` });
        return;
      }
    }
    setSynthesisFiles((files) => [...files, ...incoming]);
    if (synthesisInputRef.current) synthesisInputRef.current.value = "";
  }

  async function handleSynthesize() {
    if (isSynthesizing || synthesisCount === 0) return;
    setFeedback({ kind: "idle" });
    if (!disclosureAcked) {
      setFeedback({ kind: "error", message: "Confirm the AI privacy notice before synthesizing documents." });
      return;
    }
    if (synthesisCount > MAX_SYNTHESIS_DOCUMENTS) {
      setFeedback({ kind: "error", message: `Select at most ${MAX_SYNTHESIS_DOCUMENTS} documents to synthesize.` });
      return;
    }
    // Leave room for multipart overhead below the server's whole-request cap.
    const uploadBytes = synthesisFiles.reduce((sum, file) => sum + file.size, 0);
    if (uploadBytes > MAX_REQUEST_BYTES - 1024 * 1024) {
      setFeedback({ kind: "error", message: "The added files are too large together. Remove some and try again." });
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setFeedback({ kind: "offline", message: "You appear to be offline. Reconnect to synthesize documents." });
      return;
    }

    setIsSynthesizing(true);
    try {
      const formData = new FormData();
      formData.append("mode", "synthesis");
      formData.append("project_id", projectId);
      formData.append("ai_disclosure_ack", "true");
      for (const id of synthesisDocIds) formData.append("document_ids", id);
      for (const file of synthesisFiles) formData.append("file", file);

      const response = await fetch("/api/documents/analyze", { method: "POST", body: formData, cache: "no-store" });
      if (!response.ok) {
        const mapped = await parseDocumentApiError(response, "analyze");
        setFeedback({
          kind: mapped.kind,
          message:
            mapped.code === "document_not_found"
              ? "A selected document no longer exists. Refresh the list and try again."
              : mapped.message,
        });
        return;
      }
      const parsed = SynthesisResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        setFeedback({ kind: "error", message: "Received an unexpected synthesis response. Please try again." });
        return;
      }
      setSynthesisSession(parsed.data);
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapDocumentNetworkError(error, online, "Could not synthesize these documents right now. Please try again.");
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setIsSynthesizing(false);
    }
  }

  function handleSynthesisApplied(response: SynthesisApplyResponse) {
    setSynthesisSession(null);
    setSynthesisDocIds([]);
    setSynthesisFiles([]);
    const parts: string[] = [];
    if (response.applied.created > 0) {
      parts.push(`${response.applied.created} ${response.applied.created === 1 ? "task" : "tasks"} created`);
    }
    if (response.applied.description_updated) parts.push("project description updated");
    setFeedback({ kind: "success", message: `Synthesis applied: ${parts.join(", ")}.` });
    void loadDocuments();
    onProjectTasksChanged();
  }

  function handleDisclosureChange(checked: boolean) {
    setFallbackDisclosureAck(checked);
    writeDisclosureAck(checked);
    if (checked) {
      setShowDisclosureDetails(false);
    }
  }

  function handleIncomingFile(file: File | null) {
    setFeedback({ kind: "idle" });
    if (!file) return;

    const check = validateSelectedDocumentFile(file);
    if (!check.ok) {
      setSelectedFile(null);
      setFeedback({ kind: "error", message: check.message });
      return;
    }

    setSelectedFile(file);
  }

  function clearSelectedFile() {
    setSelectedFile(null);
    setResyncTargetName(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleAnalyzeSelectedFile() {
    if (!selectedFile || isAnalyzing) return;
    setFeedback({ kind: "idle" });

    if (!disclosureAcked) {
      setFeedback({
        kind: "error",
        message: "Confirm the AI privacy notice before analyzing a document.",
      });
      return;
    }

    const check = validateSelectedDocumentFile(selectedFile);
    if (!check.ok) {
      setFeedback({ kind: "error", message: check.message });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to analyze a document.",
      });
      return;
    }

    setIsAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("project_id", projectId);
      formData.append("ai_disclosure_ack", "true");

      const response = await fetch("/api/documents/analyze", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

      if (!response.ok) {
        const mapped = await parseDocumentApiError(response, "analyze");
        setFeedback({ kind: mapped.kind, message: mapped.message });
        setIsAnalyzing(false);
        return;
      }

      const rawJson: unknown = await response.json();
      const parsed = AnalyzeResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        setFeedback({
          kind: "error",
          message:
            "Received an unexpected analysis response. Please try again.",
        });
        setIsAnalyzing(false);
        return;
      }

      setIsAnalyzing(false);
      setReviewSession({ file: selectedFile, analysis: parsed.data });
    } catch (error) {
      const online =
        typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapDocumentNetworkError(
        error,
        online,
        "Could not analyze this document right now. Please try again.",
      );
      setFeedback({ kind: mapped.kind, message: mapped.message });
      setIsAnalyzing(false);
    }
  }

  async function handleExport(doc: ProjectDocumentRecord) {
    if (exportingDocId !== null) return;
    setFeedback({ kind: "idle" });
    setExportNotice(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to export this document.",
      });
      return;
    }

    setExportingDocId(doc.id);
    try {
      const response = await fetch(
        `/api/documents/${encodeURIComponent(doc.id)}/export`,
        {
          method: "GET",
          cache: "no-store",
        },
      );

      if (!response.ok) {
        const mapped = await parseDocumentApiError(response, "export");
        setFeedback({ kind: mapped.kind, message: mapped.message });
        setExportingDocId(null);
        return;
      }

      const fallbackFilename =
        doc.file_type === "md"
          ? `${doc.filename.replace(/\.md$/i, "")}.updated.md`
          : `${doc.filename.replace(/\.(txt|pdf)$/i, "")}.progress.md`;
      const downloadName = parseContentDispositionFilename(
        response.headers.get("content-disposition"),
        fallbackFilename,
      );
      const syncedAtHeader =
        response.headers.get("x-synced-at") ?? doc.last_synced_at;

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      try {
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = downloadName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        window.URL.revokeObjectURL(objectUrl);
      }

      setExportNotice({
        filename: downloadName,
        syncedAt: syncedAtHeader,
      });
      setExportingDocId(null);
    } catch (error) {
      const online =
        typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapDocumentNetworkError(
        error,
        online,
        "Could not export this document right now. Please try again.",
      );
      setFeedback({ kind: mapped.kind, message: mapped.message });
      setExportingDocId(null);
    }
  }

  function handleStartResync(filename: string) {
    setResyncTargetName(filename);
    setFeedback({ kind: "idle" });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  }

  function handleModalApplied(response: ApplyResponse) {
    setReviewSession(null);
    clearSelectedFile();
    setExportNotice(null);
    setFeedback({
      kind: "success",
      message: formatApplySummary(response.applied),
    });
    void loadDocuments();
    onProjectTasksChanged();
  }

  function handleModalPartialApply() {
    void loadDocuments();
    onProjectTasksChanged();
  }

  const showOfflineNotice = isOffline || feedback.kind === "offline";

  return (
    <aside
      aria-labelledby="project-docs-heading"
      className="h-fit space-y-4 rounded-xl border border-border bg-card p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="project-docs-heading"
              className="text-sm font-semibold tracking-tight text-foreground"
            >
              Project Documents
            </h2>
            <p className="text-xs text-muted-foreground">
              Hybrid AI Sync (.md, .txt, .pdf)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadDocuments()}
          disabled={docsLoading}
          aria-label="Refresh synced documents"
          className="rounded-md border border-border bg-background p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", docsLoading ? "animate-spin" : "")}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* First-upload AI privacy disclosure banner */}
      {!disclosureAcked || showDisclosureDetails ? (
        <div
          role="region"
          aria-label="AI upload privacy notice"
          className="space-y-2.5 rounded-lg border border-border bg-secondary/50 p-3.5 text-xs"
        >
          <div className="flex items-start gap-2">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-foreground"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                AI privacy notice (before first upload)
              </p>
              <p className="leading-relaxed text-muted-foreground">
                Uploaded document text is sent to your configured AI provider
                (default: Gemini API Free Tier) to suggest task updates. On the
                free tier outside EEA/CH/UK, Google may use inputs for model
                improvement and human review. Avoid confidential third-party
                data unless using a paid tier or OpenAI API in Settings.
              </p>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={disclosureAcked}
              onChange={(event) => handleDisclosureChange(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-input accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
            <span className="leading-snug">
              I understand and agree to send uploaded documents for AI analysis.
            </span>
          </label>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/35 px-3 py-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>AI privacy notice confirmed</span>
          </span>
          <button
            type="button"
            onClick={() => setShowDisclosureDetails(true)}
            className="font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Details
          </button>
        </div>
      )}

      {/* Upload dropzone */}
      <div className="space-y-2.5">
        {resyncTargetName ? (
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-secondary/50 px-2.5 py-1.5 text-[11px] text-foreground">
            <span className="truncate">
              Re-syncing: <strong>{resyncTargetName}</strong>
            </span>
            <button
              type="button"
              onClick={() => setResyncTargetName(null)}
              aria-label="Cancel re-sync target"
              className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <label htmlFor="project-document-file-input" className="sr-only">
          Choose a .md, .txt, or .pdf document to sync
        </label>
        <input
          ref={fileInputRef}
          id="project-document-file-input"
          type="file"
          accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf"
          disabled={isAnalyzing}
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            handleIncomingFile(file);
          }}
          className="sr-only"
        />

        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isAnalyzing) setIsDraggingOver(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setIsDraggingOver(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDraggingOver(false);
            if (isAnalyzing) return;
            const dropped = event.dataTransfer.files?.[0] ?? null;
            handleIncomingFile(dropped);
          }}
          className={cn(
            "rounded-lg border border-dashed px-4 py-4 text-center transition-colors",
            isDraggingOver
              ? "border-primary bg-primary/5"
              : "border-border bg-background/60",
          )}
        >
          <Upload
            className="mx-auto h-5 w-5 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="mt-2 text-xs font-medium text-foreground">
            Drop a project document here
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            .md, .txt, or .pdf up to 10 MB. Large files may fail on the free
            host.
          </p>
          <div className="mt-3">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Choose file</span>
            </button>
          </div>
        </div>

        {selectedFile ? (
          <div className="space-y-2.5 rounded-lg border border-border bg-secondary/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-foreground">
                  {selectedFile.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {formatFileSize(selectedFile.size)}
                </p>
              </div>
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={clearSelectedFile}
                aria-label="Remove selected file"
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {!disclosureAcked ? (
              <p className="text-[11px] text-muted-foreground">
                Confirm the AI privacy notice above to enable analysis.
              </p>
            ) : null}

            <button
              type="button"
              disabled={isAnalyzing || isOffline || !disclosureAcked}
              onClick={() => void handleAnalyzeSelectedFile()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isAnalyzing ? (
                <>
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Analyzing document…</span>
                </>
              ) : (
                <span>Analyze Document</span>
              )}
            </button>
          </div>
        ) : null}
      </div>

      {/* Feedback & export notices */}
      {showOfflineNotice ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-border bg-secondary/70 px-3 py-2.5 text-xs text-foreground"
        >
          <WifiOff
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-muted-foreground">
            {feedback.kind === "offline"
              ? feedback.message
              : "You are offline. Reconnect to analyze, apply, or export documents."}
          </p>
        </div>
      ) : null}

      {feedback.kind === "error" ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-foreground"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ kind: "idle" })}
            aria-label="Dismiss error message"
            className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {feedback.kind === "success" ? (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2.5 text-xs text-foreground"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground"
              aria-hidden="true"
            />
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ kind: "idle" })}
            aria-label="Dismiss status message"
            className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {exportNotice ? (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2.5 text-xs text-foreground"
        >
          <div className="space-y-1">
            <p className="font-medium">Downloaded {exportNotice.filename}</p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {exportNotice.syncedAt
                ? `Based on last synced snapshot (${formatSyncedAtDisplay(exportNotice.syncedAt, timezone)}). `
                : "Based on stored snapshot. "}
              Re-sync first if you edited the file locally.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            aria-label="Dismiss export notice"
            className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Synced documents list */}
      <div className="space-y-2.5 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Synced Documents
          </h3>
          {!docsLoading && !docsError ? (
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {documents.length}
            </span>
          ) : null}
        </div>

        {docsLoading ? (
          <div className="space-y-2" aria-label="Loading synced documents">
            <div className="h-20 animate-pulse rounded-lg border border-border bg-secondary/40" />
            <div className="h-20 animate-pulse rounded-lg border border-border bg-secondary/40" />
          </div>
        ) : docsError ? (
          <div
            role="alert"
            className="space-y-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-foreground"
          >
            <div className="flex items-start gap-2">
              {docsError.kind === "offline" ? (
                <WifiOff
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
                  aria-hidden="true"
                />
              )}
              <p className="text-muted-foreground">{docsError.message}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadDocuments()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : documents.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-background/50 px-3.5 py-5 text-center">
            <p className="text-xs font-medium text-foreground">
              No synced documents yet
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Upload a .md, .txt, or .pdf plan above to review task diffs before
              applying changes.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {documents.map((doc) => {
              const isExporting = exportingDocId === doc.id;
              const exportLabel =
                doc.file_type === "md"
                  ? "Export Updated Markdown"
                  : "Export Progress Summary (.md)";

              return (
                <li
                  key={doc.id}
                  className="space-y-2.5 rounded-lg border border-border bg-background/70 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <input
                      type="checkbox"
                      checked={synthesisDocIds.includes(doc.id)}
                      disabled={isSynthesizing}
                      onChange={(event) => toggleSynthesisDoc(doc.id, event.target.checked)}
                      aria-label={`Include ${doc.filename} in synthesis`}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-input accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="break-words text-xs font-semibold text-foreground">
                        {doc.filename}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Last synced:{" "}
                        {formatSyncedAtDisplay(doc.last_synced_at, timezone)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                      .{doc.file_type}
                    </span>
                  </div>

                  {doc.last_summary ? (
                    <p className="break-words text-xs leading-relaxed text-muted-foreground">
                      {doc.last_summary}
                    </p>
                  ) : null}

                  <p className="text-[11px] text-muted-foreground">
                    Exports reflect the last synced snapshot — re-sync first if
                    you edited the file locally.
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isAnalyzing || isOffline}
                      onClick={() => handleStartResync(doc.filename)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      <span>Re-sync</span>
                    </button>

                    <button
                      type="button"
                      disabled={exportingDocId !== null || isOffline}
                      onClick={() => void handleExport(doc)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isExporting ? (
                        <>
                          <Loader2
                            className="h-3 w-3 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Exporting…</span>
                        </>
                      ) : (
                        <>
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>{exportLabel}</span>
                        </>
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* M6.2 multi-document synthesis */}
      <section aria-labelledby="project-synthesis-heading" className="space-y-2.5 border-t border-border pt-4">
        <h3
          id="project-synthesis-heading"
          className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Synthesize Across Documents
        </h3>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Tick synced documents above and/or add files (added files are read once and not saved).
          One AI pass proposes new open tasks and an updated project description for your review.
          Up to {MAX_SYNTHESIS_DOCUMENTS} documents.
        </p>

        {projectDescription !== undefined ? (
          <div className="rounded-lg border border-border bg-background/70 px-3 py-2.5 text-xs">
            <p className="text-[11px] font-medium text-muted-foreground">Project description</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-foreground">
              {projectDescription ?? "None yet. A synthesis can propose one."}
            </p>
          </div>
        ) : null}

        <label htmlFor="project-synthesis-file-input" className="sr-only">
          Add .md, .txt, or .pdf files to the synthesis
        </label>
        <input
          ref={synthesisInputRef}
          id="project-synthesis-file-input"
          type="file"
          multiple
          accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf"
          disabled={isSynthesizing}
          onChange={(event) => handleSynthesisFiles(event.target.files)}
          className="sr-only"
        />

        {synthesisFiles.length > 0 ? (
          <ul className="space-y-1.5" aria-label="Files added to the synthesis">
            {synthesisFiles.map((file, index) => (
              <li
                key={`${file.name}-${index}`}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-secondary/40 px-2.5 py-1.5 text-[11px]"
              >
                <span className="min-w-0 truncate text-foreground">
                  {file.name} · {formatFileSize(file.size)}
                </span>
                <button
                  type="button"
                  disabled={isSynthesizing}
                  onClick={() => setSynthesisFiles((files) => files.filter((_, other) => other !== index))}
                  aria-label={`Remove ${file.name} from the synthesis`}
                  className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {synthesisCount > MAX_SYNTHESIS_DOCUMENTS ? (
          <p role="alert" className="text-[11px] text-destructive">
            {synthesisCount} selected. Choose at most {MAX_SYNTHESIS_DOCUMENTS}.
          </p>
        ) : null}

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={isSynthesizing}
            onClick={() => synthesisInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload className="h-3 w-3" aria-hidden="true" />
            <span>Add files</span>
          </button>
          <button
            type="button"
            disabled={
              isSynthesizing ||
              isAnalyzing ||
              isOffline ||
              !disclosureAcked ||
              synthesisCount === 0 ||
              synthesisCount > MAX_SYNTHESIS_DOCUMENTS
            }
            onClick={() => void handleSynthesize()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[11px] font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSynthesizing ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span>Synthesizing…</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Synthesize Selected ({synthesisCount})</span>
              </>
            )}
          </button>
        </div>
        {!disclosureAcked ? (
          <p className="text-[11px] text-muted-foreground">Confirm the AI privacy notice above to enable synthesis.</p>
        ) : null}
      </section>

      {synthesisSession ? (
        <SynthesisReviewModal
          projectId={projectId}
          analysis={synthesisSession}
          isOffline={isOffline}
          onClose={() => setSynthesisSession(null)}
          onApplied={handleSynthesisApplied}
          onPartialApply={() => {
            void loadDocuments();
            onProjectTasksChanged();
          }}
        />
      ) : null}

      {reviewSession ? (
        <SyncReviewModal
          open={true}
          projectId={projectId}
          file={reviewSession.file}
          analysis={reviewSession.analysis}
          timezone={timezone}
          isOffline={isOffline}
          onClose={() => setReviewSession(null)}
          onAnalysisUpdated={(nextAnalysis) =>
            setReviewSession((prev) =>
              prev ? { ...prev, analysis: nextAnalysis } : null,
            )
          }
          onApplied={handleModalApplied}
          onPartialApply={handleModalPartialApply}
        />
      ) : null}
    </aside>
  );
}
