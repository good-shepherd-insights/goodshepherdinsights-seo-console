import { useMemo } from "react";
import type { OnChangeFn, Row, SortingState } from "@tanstack/react-table";
import {
  DataTable,
  makeSelectionColumn,
  useDataTable,
  useSelectionAnchor,
  type DataTableFrameProps,
} from "@/client/components/table/DataTable";
import {
  buildBacklinksColumns,
  type BacklinksDisplayRow,
} from "./BacklinksTableColumns";
import type { BacklinksRow } from "./backlinksPageTypes";
import type { BacklinksDomainExpansion } from "./useBacklinksDomainExpansion";
import type { DomainRatings } from "./useAhrefsDomainRatings";
import {
  DisavowSelection,
  spamRowSelection,
  useDisavowSelection,
} from "./DisavowSelection";

/** Interleaves expanded domains' extra links beneath their page row. */
function buildDisplayRows(
  rows: BacklinksRow[],
  expansion: BacklinksDomainExpansion | null,
): BacklinksDisplayRow[] {
  if (!expansion) {
    return rows.map((row, index) => ({
      kind: "link",
      id: String(index),
      row,
      depth: 0,
      expandable: false,
      expanded: false,
    }));
  }

  const out: BacklinksDisplayRow[] = [];
  for (const [index, row] of rows.entries()) {
    const id = String(index);
    const domain = row.domainFrom;
    const expanded = Boolean(domain && expansion.expandedDomains.has(domain));
    out.push({
      kind: "link",
      id,
      row,
      depth: 0,
      expandable: Boolean(domain),
      expanded,
    });
    if (!expanded || !domain) continue;

    const entry = expansion.entriesByDomain[domain];
    if (!entry || entry.status === "loading") {
      out.push({
        kind: "status",
        id: `${id}.status`,
        domain,
        status: "loading",
      });
    } else if (entry.status === "error") {
      out.push({ kind: "status", id: `${id}.status`, domain, status: "error" });
    } else {
      // The page row already shows the domain's strongest link; list the rest.
      const children = entry.rows.filter(
        (child) =>
          !(
            child.urlFrom === row.urlFrom &&
            child.urlTo === row.urlTo &&
            child.anchor === row.anchor
          ),
      );
      if (children.length === 0) {
        out.push({
          kind: "status",
          id: `${id}.status`,
          domain,
          status: "empty",
        });
      } else {
        for (const [childIndex, child] of children.entries()) {
          out.push({
            kind: "link",
            id: `${id}.${childIndex}`,
            row: child,
            depth: 1,
            expandable: false,
            expanded: false,
          });
        }
      }
    }
  }
  return out;
}

function tintExpandedRow(row: Row<BacklinksDisplayRow>) {
  const displayRow = row.original;
  return displayRow.kind !== "link" || displayRow.depth > 0
    ? "bg-muted/50"
    : undefined;
}

export function BacklinksTable({
  rows,
  domainRatings,
  sorting,
  onSortingChange,
  expansion,
  target,
  footer,
  ...frame
}: DataTableFrameProps & {
  rows: BacklinksRow[];
  /** The searched site, for the disavow file. */
  target: string;
  domainRatings: DomainRatings | null;
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  /** Present in the one-per-domain view; null when listing all links. */
  expansion: BacklinksDomainExpansion | null;
}) {
  const selectAnchorRef = useSelectionAnchor();
  const columns = useMemo(
    () =>
      [
        makeSelectionColumn<BacklinksDisplayRow>(selectAnchorRef, (row) =>
          row.original.kind === "link"
            ? `Select ${row.original.row.urlFrom ?? row.original.row.domainFrom ?? "link"}`
            : "Select row",
        ),
        ...buildBacklinksColumns(domainRatings, expansion?.toggleDomain),
      ].map((column) => ({
        ...column,
        // Tints a domain's expanded links and its status row.
        meta: { ...column.meta, cellClassName: tintExpandedRow },
      })),
    [domainRatings, expansion?.toggleDomain, selectAnchorRef],
  );
  const displayRows = useMemo(
    () => buildDisplayRows(rows, expansion),
    [rows, expansion],
  );
  const disavow = useDisavowSelection(rows, () =>
    spamRowSelection(
      displayRows,
      (displayRow) => displayRow.id,
      (displayRow) =>
        displayRow.kind === "link" ? displayRow.row.spamScore : null,
    ),
  );

  const table = useDataTable({
    data: displayRows,
    columns,
    state: { sorting, rowSelection: disavow.rowSelection },
    onSortingChange,
    onRowSelectionChange: disavow.onRowSelectionChange,
    getRowId: (displayRow) => displayRow.id,
    enableRowSelection: (row) => row.original.kind === "link",
    manualSorting: true,
  });
  const selected = table.getSelectedRowModel().rows.flatMap(({ original }) =>
    original.kind === "link"
      ? [
          {
            domain: original.row.domainFrom,
            spamScore: original.row.spamScore,
            rank: original.row.domainFromRank,
          },
        ]
      : [],
  );

  return (
    <DataTable
      table={table}
      empty={{ title: "No backlinks found for this target." }}
      footer={
        <>
          {footer}
          <DisavowSelection
            selected={selected}
            open={disavow.open}
            onOpenChange={disavow.setOpen}
            onClear={disavow.clear}
            target={target}
          />
        </>
      }
      {...frame}
    />
  );
}
