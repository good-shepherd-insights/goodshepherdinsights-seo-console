import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { QueryError } from "@/client/components/QueryState";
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
import { formatWhen } from "@/client/features/google-writes/useWriteGrant";
import { listGscSitemaps } from "@/serverFunctions/googleWrites";
import { PRODUCT_NAME } from "@/shared/branding";

type SitemapRow = Extract<
  Awaited<ReturnType<typeof listGscSitemaps>>,
  { connected: true }
>["sitemaps"][number];

const plural = (count: number, word: string) =>
  `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

function status(row: SitemapRow): [string, string] {
  if (row.errors > 0)
    return ["Google couldn’t read all of it", "text-destructive"];
  if (row.isPending) return ["Waiting for Google", "text-info"];
  if (!row.lastDownloaded) return ["Not read yet", "text-muted-foreground"];
  return ["Read by Google", "text-success"];
}

function problems(row: SitemapRow) {
  const parts = [
    row.errors > 0 ? plural(row.errors, "error") : "",
    row.warnings > 0 ? plural(row.warnings, "warning") : "",
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "None";
}

/** The property's sitemaps, read from Search Console only when asked. */
export function SitemapsTable({
  projectId,
  sent,
}: {
  projectId: string;
  sent: { url: string; sentAt: string } | null;
}) {
  const [read, setRead] = useState(false);
  const list = useQuery({
    queryKey: ["gscSitemaps", projectId],
    queryFn: () => listGscSitemaps({ data: { projectId } }),
    enabled: read,
  });
  const rows = list.data?.connected ? list.data.sitemaps : [];
  const sentRow =
    sent && !rows.some((row) => row.path === sent.url) ? sent : null;
  const cell = "py-3 align-top";
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <h3 className="font-medium">Your sitemaps in Search Console</h3>
        {list.isFetching ? (
          <span role="status" className="text-sm text-info">
            Reading sitemaps from Search Console…
          </span>
        ) : null}
      </div>
      {list.isError ? (
        <QueryError
          error={list.error}
          fallback="Could not read sitemaps"
          onRetry={() => void list.refetch()}
        />
      ) : null}
      {sentRow || list.isFetching || rows.length > 0 ? (
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead>Sitemap</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Pages found</TableHead>
              <TableHead>Last read by Google</TableHead>
              <TableHead>Problems</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sentRow ? (
              <TableRow>
                <TableCell
                  className={cn(cell, "wrap-anywhere whitespace-normal")}
                >
                  {sentRow.url}
                </TableCell>
                <TableCell className={cn(cell, "text-info")}>
                  Sent {formatWhen(sentRow.sentAt)}, waiting for Google
                </TableCell>
                <TableCell
                  className={cn(cell, "text-right text-muted-foreground")}
                >
                  Not read yet
                </TableCell>
                <TableCell className={cn(cell, "text-muted-foreground")}>
                  Not yet
                </TableCell>
                <TableCell className={cn(cell, "text-muted-foreground")}>
                  Not read yet
                </TableCell>
              </TableRow>
            ) : null}
            {list.isFetching
              ? ["w-7/12", "w-5/12", "w-1/2"].map((width) => (
                  <TableRow key={width} aria-hidden>
                    <TableCell colSpan={5} className="py-3.5">
                      <Skeleton className={cn("h-3", width)} />
                    </TableCell>
                  </TableRow>
                ))
              : rows.map((row) => {
                  const [label, tone] = status(row);
                  return (
                    <TableRow key={row.path}>
                      <TableCell
                        className={cn(cell, "wrap-anywhere whitespace-normal")}
                      >
                        {row.path}
                      </TableCell>
                      <TableCell className={cn(cell, tone)}>{label}</TableCell>
                      <TableCell
                        className={cn(cell, "text-right tabular-nums")}
                      >
                        {row.submitted.toLocaleString()}
                        {row.indexed > 0
                          ? ` · ${row.indexed.toLocaleString()} indexed`
                          : ""}
                      </TableCell>
                      <TableCell className={cn(cell, "text-muted-foreground")}>
                        {row.lastDownloaded
                          ? formatWhen(row.lastDownloaded)
                          : "Not yet"}
                      </TableCell>
                      <TableCell
                        className={cn(
                          cell,
                          row.errors > 0
                            ? "text-destructive"
                            : row.warnings > 0
                              ? "text-amber-700 dark:text-warning"
                              : "text-muted-foreground",
                        )}
                      >
                        {problems(row)}
                      </TableCell>
                    </TableRow>
                  );
                })}
          </TableBody>
        </Table>
      ) : null}
      {list.isSuccess && !list.isFetching && rows.length === 0 ? (
        <p className="border-t border-border pt-4 text-sm text-muted-foreground">
          Search Console has no sitemaps for this property yet.
        </p>
      ) : null}
      {read ? null : (
        <div className="flex flex-col items-start gap-2.5 border-t border-border pt-4">
          <strong className="font-medium">Not read yet</strong>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {PRODUCT_NAME} hasn’t read your sitemap list from Search Console.
            Reading shows each sitemap, whether Google could open it, and how
            many pages it found.
          </p>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
            <Button variant="outline" onClick={() => setRead(true)}>
              Read sitemaps
            </Button>
            <span className="text-sm text-muted-foreground">
              Free. Only reads, nothing changes in Search Console.
            </span>
          </div>
        </div>
      )}
    </>
  );
}
