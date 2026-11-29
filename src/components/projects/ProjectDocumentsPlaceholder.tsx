import { FileCheck2, FileText, GitCompareArrows, Upload } from "lucide-react";

export function ProjectDocumentsPlaceholder() {
  return (
    <aside
      aria-labelledby="project-docs-heading"
      className="h-fit rounded-xl border border-dashed border-border bg-card/70 p-5"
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
            <p className="text-xs text-muted-foreground">AI Sync Panel</p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          Coming in M4
        </span>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        This slot is reserved for hybrid document sync. Once Milestone M4 lands,
        you will be able to connect project specs directly to this milestone
        list without overwriting your edits silently.
      </p>

      <ul className="mt-4 space-y-2.5 border-t border-border pt-4 text-xs text-muted-foreground">
        <li className="flex items-start gap-2.5">
          <Upload
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <span>
            Upload <strong className="font-medium text-foreground">.md</strong>,{" "}
            <strong className="font-medium text-foreground">.txt</strong>, or{" "}
            <strong className="font-medium text-foreground">.pdf</strong>{" "}
            project plans and checklists.
          </span>
        </li>
        <li className="flex items-start gap-2.5">
          <GitCompareArrows
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <span>
            Review 3-way reconciliation diffs with verbatim quotes before
            applying any task changes.
          </span>
        </li>
        <li className="flex items-start gap-2.5">
          <FileCheck2
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <span>
            Export updated Markdown with only your checkbox changes patched in
            place.
          </span>
        </li>
      </ul>
    </aside>
  );
}
