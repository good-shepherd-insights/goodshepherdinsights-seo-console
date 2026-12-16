import type { ReactNode } from "react";
import { Card, CardContent } from "@/client/components/ui/card";
import { Skeleton } from "@/client/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import type { getBingReport } from "@/serverFunctions/bing";
import { BING_DATA_NOTE } from "./bingQueries";

type Report = Extract<
  Awaited<ReturnType<typeof getBingReport>>,
  { status: "ok" }
>["data"];

const numberFormat = new Intl.NumberFormat("en-US");
const fmt = (value: number) => numberFormat.format(value);
const ctr = (clicks: number, impressions: number) =>
  impressions ? `${((clicks / impressions) * 100).toFixed(1)}%` : "–";

type Column = { name: string; right?: boolean };

function Section({
  title,
  note,
  columns,
  rows,
  empty,
}: {
  title: string;
  note?: string;
  columns: Column[];
  /** null while Bing is being read. */
  rows: ReactNode[][] | null;
  empty: string;
}) {
  return (
    <TableCard>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pt-4">
        <h2 className="text-lg font-medium">{title}</h2>
        {note ? (
          <span className="text-sm text-muted-foreground">{note}</span>
        ) : null}
      </div>
      <Table aria-busy={rows === null}>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead
                key={column.name}
                className={column.right ? "text-right" : undefined}
              >
                {column.name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows === null ? (
            [0, 1, 2, 3].map((row) => (
              <TableRow key={row}>
                {columns.map((column) => (
                  <TableCell key={column.name}>
                    <Skeleton className="h-3 w-2/3" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="text-muted-foreground"
              >
                {empty}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((cells, index) => (
              <TableRow key={index}>
                {cells.map((cell, column) => (
                  <TableCell
                    key={column}
                    className={
                      columns[column]?.right
                        ? "text-right tabular-nums"
                        : "break-all"
                    }
                  >
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </TableCard>
  );
}

/** Bing's totals, top queries and pages, and crawl problems; skeletons while
 *  `report` is still being read. */
export function BingReport({ report }: { report: Report | null }) {
  const summary = report?.summary;
  const tiles: Array<[string, string | null]> = [
    ["Clicks", summary ? fmt(summary.clicks) : null],
    ["Impressions", summary ? fmt(summary.impressions) : null],
    [
      "Click-through rate",
      summary ? ctr(summary.clicks, summary.impressions) : null,
    ],
  ];
  const reading = report ? undefined : "Reading from Bing…";
  return (
    <>
      <Card size="lg">
        <CardContent className="space-y-3">
          {summary ? (
            <p className="text-sm text-muted-foreground">
              {summary.hasData
                ? `${summary.window.startDate} to ${summary.window.endDate}, Bing's latest 28 days`
                : "Bing has no traffic data for this site yet. Zeros here mean no data, not no traffic."}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-3">
            {tiles.map(([name, value]) => (
              <div key={name} className="rounded-lg border border-border p-4">
                <div className="text-sm text-muted-foreground">{name}</div>
                {value === null ? (
                  <Skeleton className="mt-3 h-6 w-3/5" />
                ) : (
                  <div className="mt-1 text-2xl font-semibold tabular-nums">
                    {value}
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{BING_DATA_NOTE}</p>
        </CardContent>
      </Card>
      <Section
        title="Queries"
        note={reading}
        columns={[
          { name: "Query" },
          { name: "Clicks", right: true },
          { name: "Impressions", right: true },
          { name: "Avg. position", right: true },
        ]}
        rows={
          report?.queries.map((row) => [
            row.key,
            fmt(row.clicks),
            fmt(row.impressions),
            row.position === null ? "–" : row.position.toFixed(1),
          ]) ?? null
        }
        empty="Bing listed no searches for these weeks."
      />
      <Section
        title="Pages"
        note={reading}
        columns={[
          { name: "Page" },
          { name: "Clicks", right: true },
          { name: "Impressions", right: true },
        ]}
        rows={
          report?.pages.map((row) => [
            row.key,
            fmt(row.clicks),
            fmt(row.impressions),
          ]) ?? null
        }
        empty="Bing listed no pages for these weeks."
      />
      <Section
        title="Crawl problems Bing found"
        note={reading}
        columns={[{ name: "Problem" }, { name: "Pages", right: true }]}
        rows={
          report?.crawlIssues.map((row) => [row.problem, fmt(row.pages)]) ??
          null
        }
        empty="Bing lists no crawl problems for this site."
      />
    </>
  );
}
