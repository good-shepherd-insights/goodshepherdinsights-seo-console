import { useState } from "react";
import { sort } from "remeda";
import type { RowSelectionState, Updater } from "@tanstack/react-table";
import { Ban, Download, ExternalLink } from "lucide-react";
import {
  TableBulkActionBar,
  TableBulkActionButton,
} from "@/client/components/table/TableBulkActionBar";
import { Button } from "@/client/components/ui/button";
import { downloadFile } from "@/client/lib/download";
import {
  DISAVOW_LINKS_TOOL_URL,
  buildDisavowFile,
  disavowPropertyNote,
} from "@/shared/disavow";
import { DEFAULT_BACKLINKS_SPAM_THRESHOLD } from "@/types/schemas/backlinks";
import { formatDecimal, formatNumber } from "./backlinksPageUtils";

/** What a ticked row adds to the disavow file. */
type DisavowCandidate = {
  domain: string | null;
  spamScore: number | null;
  rank: number | null;
};

/** The ids of the rows whose spam score is at or above the spam threshold. */
export function spamRowSelection<TRow>(
  rows: readonly TRow[],
  getRowId: (row: TRow, index: number) => string,
  getSpamScore: (row: TRow) => number | null | undefined,
): RowSelectionState {
  const selection: RowSelectionState = {};
  for (const [index, row] of rows.entries()) {
    const score = getSpamScore(row);
    if (score != null && score >= DEFAULT_BACKLINKS_SPAM_THRESHOLD) {
      selection[getRowId(row, index)] = true;
    }
  }
  return selection;
}

/**
 * Row selection for a backlinks table, plus whether its disavow file is open.
 * Both start over when `rows` changes (a new page, sort, filter or target):
 * spam-flagged rows come ticked and the file is closed.
 */
export function useDisavowSelection(
  rows: unknown,
  initialSelection: () => RowSelectionState,
) {
  const [state, setState] = useState(() => ({
    rows,
    selection: initialSelection(),
    open: false,
  }));
  const current =
    state.rows === rows
      ? state
      : { rows, selection: initialSelection(), open: false };
  return {
    rowSelection: current.selection,
    onRowSelectionChange: (updater: Updater<RowSelectionState>) =>
      setState({
        ...current,
        selection:
          typeof updater === "function" ? updater(current.selection) : updater,
      }),
    open: current.open,
    setOpen: (open: boolean) => setState({ ...current, open }),
    clear: () => setState({ ...current, selection: {}, open: false }),
  };
}

/**
 * The bulk action bar for the ticked rows and, once Disavow is pressed, the
 * disavow file built from their domains. Free: it uses only the loaded rows.
 */
export function DisavowSelection({
  selected,
  open,
  onOpenChange,
  onClear,
  target,
}: {
  /** The ticked rows. */
  selected: DisavowCandidate[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClear: () => void;
  /** The searched site, named in the file's comment and its file name. */
  target: string;
}) {
  const domains = uniqueDomains(selected);
  return (
    <>
      {open && domains.length > 0 ? (
        <DisavowFile domains={domains} target={target} />
      ) : null}
      <TableBulkActionBar
        selectedCount={selected.length}
        onClear={onClear}
        actions={
          <div className="flex items-center px-1.5">
            <TableBulkActionButton
              icon={<Ban className="size-3.5" />}
              pressed={open}
              onClick={() => onOpenChange(!open)}
            >
              Disavow
            </TableBulkActionButton>
          </div>
        }
      />
    </>
  );
}

type DisavowDomain = DisavowCandidate & { domain: string };

/** One entry per domain, the first ticked row's, sorted by domain. */
function uniqueDomains(rows: DisavowCandidate[]): DisavowDomain[] {
  const byDomain = new Map<string, DisavowDomain>();
  for (const row of rows) {
    const domain = row.domain?.trim().toLowerCase().replace(/\.$/, "");
    if (domain && !byDomain.has(domain)) {
      byDomain.set(domain, { ...row, domain });
    }
  }
  return sort([...byDomain.values()], (a, b) =>
    a.domain.localeCompare(b.domain),
  );
}

function describeDomain({ domain, spamScore, rank }: DisavowDomain) {
  const facts = [
    spamScore == null ? null : `spam ${formatDecimal(spamScore)}`,
    rank == null ? null : `rank ${formatNumber(rank)}`,
  ].filter(Boolean);
  return facts.length > 0 ? `${domain} (${facts.join(", ")})` : domain;
}

const NAMED_DOMAINS = 3;

function describeDomains(domains: DisavowDomain[]) {
  const named = domains.slice(0, NAMED_DOMAINS).map(describeDomain);
  const rest = domains.length - named.length;
  if (rest > 0) return `${named.join(", ")} and ${rest} more`;
  if (named.length === 1) return named[0];
  return `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
}

function DisavowFile({
  domains,
  target,
}: {
  domains: DisavowDomain[];
  target: string;
}) {
  const fileText = buildDisavowFile(
    domains.map((row) => row.domain),
    [
      `Disavow file for ${target}`,
      `Made on ${new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}, reviewed by you`,
    ],
  );
  const fileName = `${target.replace(/[^a-z0-9.-]+/gi, "-")}-disavow.txt`;

  return (
    <section
      aria-label="Disavow file"
      className="mx-4 mb-4 rounded-xl border border-border bg-muted/40 p-4 text-[15px]"
    >
      <h3 className="text-lg font-medium">Disavow file</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Built from the {domains.length}{" "}
        {domains.length === 1 ? "domain" : "domains"} selected in Links:{" "}
        {describeDomains(domains)}.{" "}
        <span className="font-medium text-foreground">Note:</span> Check before
        you disavow. Google says most sites don&apos;t need to; use it for links
        you paid for or can&apos;t get removed.
      </p>
      <div className="mt-3.5 grid items-end gap-5 md:grid-cols-[1fr_auto]">
        <pre
          role="region"
          aria-label="File preview"
          className="max-h-[480px] min-w-0 overflow-y-auto rounded-lg border border-border bg-background px-4 py-3.5 font-mono text-[13px] leading-[1.7] break-all whitespace-pre-wrap"
        >
          {fileText.split("\n").map((line, index) =>
            line.startsWith("#") ? (
              <span key={index} className="text-muted-foreground">
                {line}
                {"\n"}
              </span>
            ) : (
              `${line}${line ? "\n" : ""}`
            ),
          )}
        </pre>
        <div className="flex flex-col gap-2.5">
          <Button
            onClick={() => downloadFile(fileText, fileName, "text/plain")}
          >
            <Download />
            Download {fileName}
          </Button>
          <Button
            variant="outline"
            nativeButton={false}
            render={
              <a
                href={DISAVOW_LINKS_TOOL_URL}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            Open Google&apos;s Disavow links tool
            <ExternalLink />
          </Button>
          <p className="max-w-xs text-sm text-muted-foreground">
            {disavowPropertyNote(target)}
          </p>
        </div>
      </div>
    </section>
  );
}
