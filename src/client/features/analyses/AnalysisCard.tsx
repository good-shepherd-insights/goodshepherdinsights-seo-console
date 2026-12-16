import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Circle } from "lucide-react";
import { CardShell } from "@/client/components/CardShell";
import { EmptyState } from "@/client/components/EmptyState";
import { Button } from "@/client/components/ui/button";
import { Skeleton } from "@/client/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import { QueryError } from "@/client/components/QueryState";
import { cardTableClass } from "@/client/features/dashboard/cardParts";
import { runAnalysis } from "@/serverFunctions/analyses";
import { PRODUCT_NAME } from "@/shared/branding";
import {
  ANALYSES,
  type AnalysisId,
  type AnalysisResult,
} from "@/shared/analyses";

const SOURCES = { gsc: "Search Console", ga4: "Google Analytics" };

const analysisQueryKey = (projectId: string, id: AnalysisId) => [
  "analysis",
  projectId,
  id,
];

/**
 * A ready-made analysis on the dashboard. Nothing is read until Read now;
 * the result is computed from saved history and kept in the query cache.
 */
export function AnalysisCard({
  projectId,
  analysisId,
  siteLabel,
}: {
  projectId: string;
  analysisId: AnalysisId;
  /** The connected Search Console property, for the meta line. */
  siteLabel: string | null;
}) {
  const def = ANALYSES[analysisId];
  const queryClient = useQueryClient();
  const queryKey = analysisQueryKey(projectId, analysisId);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      runAnalysis({ data: { projectId, analysisId }, signal }),
    enabled: false,
    staleTime: Infinity,
  });
  const reading = query.isFetching;
  const status = reading
    ? "Reading"
    : query.data
      ? `Read at ${new Date(query.dataUpdatedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
      : "Not read yet";
  const sources = def.needs.map((need) => SOURCES[need]).join(" and ");

  return (
    <CardShell
      title={def.name}
      sam={def.name}
      meta={[sources, siteLabel, status].filter(Boolean).join(" · ")}
      action={
        reading ? (
          <Button
            variant="outline"
            onClick={() => void queryClient.cancelQueries({ queryKey })}
          >
            Cancel
          </Button>
        ) : query.data ? (
          <Button variant="outline" onClick={() => void query.refetch()}>
            Read again
          </Button>
        ) : null
      }
    >
      {reading ? (
        <ReadingSkeleton sources={sources} />
      ) : query.isError ? (
        <QueryError
          error={query.error}
          fallback={`Couldn't read the saved ${sources} history`}
          onRetry={() => void query.refetch()}
          isRetrying={reading}
        />
      ) : query.data ? (
        <AnalysisResultView result={query.data} />
      ) : (
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <div className="min-w-0 flex-[2_1_26rem]">
            <p className="mb-2 text-sm">What it will check, {def.days}:</p>
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {def.checks.map((check) => (
                <li
                  key={check.name}
                  className="flex items-start gap-2.5 border-t py-2"
                >
                  <Circle
                    aria-hidden
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm">{check.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {check.how}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex min-w-0 flex-[1_1_14rem] flex-col gap-2.5 rounded-lg border p-4">
            <strong className="font-medium">Not read yet</strong>
            <span className="text-sm text-muted-foreground">
              Reads the {sources} history saved in {PRODUCT_NAME}. It takes a
              few seconds.
            </span>
            <Button onClick={() => void query.refetch()}>Read now</Button>
            <span className="text-xs text-muted-foreground">
              Free. Nothing is read from Google and nothing changes there.
            </span>
          </div>
        </div>
      )}
    </CardShell>
  );
}

function ReadingSkeleton({ sources }: { sources: string }) {
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-sm text-muted-foreground">
        Reading the saved {sources} history
      </p>
      <div aria-hidden className="flex flex-col gap-4">
        <Skeleton className="h-5 w-[min(35rem,90%)]" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}

function AnalysisResultView({ result }: { result: AnalysisResult }) {
  if (result.status === "no_history")
    return (
      <EmptyState
        variant="plain"
        title="No saved history yet"
        description={result.message}
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{result.period}</p>
      {result.tiles.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {result.tiles.map((tile) => (
            <div key={tile.label} className="rounded-lg border px-4 py-3">
              <div className="text-sm text-muted-foreground">{tile.label}</div>
              <div className="mt-1 text-2xl font-medium">{tile.value}</div>
              <div className="text-xs text-muted-foreground">{tile.detail}</div>
            </div>
          ))}
        </div>
      ) : null}
      <ul className="flex flex-col gap-2">
        {result.findings.map((finding) => (
          <li key={finding.text} className="text-sm">
            {finding.text}
            <span className="block text-xs text-muted-foreground">
              From: {finding.source}
            </span>
          </li>
        ))}
      </ul>
      {result.tables.map((table) => (
        <section key={table.title} aria-label={table.title}>
          <h3 className="mb-1 text-sm font-medium">{table.title}</h3>
          {table.rows.length ? (
            <div className="overflow-x-auto">
              <Table className={cardTableClass}>
                <TableHeader>
                  <TableRow>
                    {table.columns.map((column) => (
                      <TableHead
                        key={column.header}
                        className={column.right ? "text-right" : undefined}
                      >
                        {column.header}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {table.rows.map((row, index) => (
                    <TableRow key={index}>
                      {row.map((cell, cellIndex) => (
                        <TableCell
                          key={cellIndex}
                          className={
                            table.columns[cellIndex]?.right
                              ? "text-right tabular-nums"
                              : "max-w-[24rem] truncate"
                          }
                          title={cell}
                        >
                          {cell}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{table.empty}</p>
          )}
        </section>
      ))}
      <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
        {result.limits.map((limit) => (
          <li key={limit}>{limit}</li>
        ))}
      </ul>
    </div>
  );
}
