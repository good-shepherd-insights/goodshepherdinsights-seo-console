import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Radio } from "lucide-react";
import { useState } from "react";
import { CardShell } from "@/client/components/CardShell";
import { Button } from "@/client/components/ui/button";
import { Skeleton } from "@/client/components/ui/skeleton";
import {
  deviceLabel,
  ga4ErrorMessage,
} from "@/client/features/visitors/visitorsLabels";
import { getGa4LiveVisitors } from "@/serverFunctions/ga4";

const REFRESH_MS = 60_000;

/** Realtime visitors, read only after "Show live visitors" and refreshed each
 *  minute while open. Stopping, or leaving the page, stops the reads. */
export function LiveVisitorsCard({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const queryKey = ["ga4LiveVisitors", projectId];
  const live = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      getGa4LiveVisitors({ data: { projectId }, signal }),
    enabled: open,
    refetchInterval: open ? REFRESH_MS : false,
    staleTime: REFRESH_MS,
    retry: false,
  });

  const stop = () => {
    setOpen(false);
    void queryClient.cancelQueries({ queryKey });
  };

  return (
    <CardShell
      title="Live visitors"
      icon={<Radio className="size-5 text-info" aria-hidden />}
      sam="Live visitors"
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 max-w-3xl text-sm text-muted-foreground">
          People on the site in the last 30 minutes, by page and by device.
        </p>
        {!open ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed border-border p-4">
            <Button onClick={() => setOpen(true)}>Show live visitors</Button>
            <span className="min-w-0 flex-[1_1_260px] text-sm text-muted-foreground">
              Free. Refreshes every minute, only while this card is open.
              Closing it stops the refresh.
            </span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {live.isFetching ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-2 text-sm text-info"
                >
                  <span
                    aria-hidden
                    className="size-2 rounded-full bg-current"
                  />
                  Reading Google Analytics
                </span>
              ) : null}
              <span className="text-sm text-muted-foreground">
                Refreshes every minute while open.
              </span>
              <Button variant="outline" className="ml-auto" onClick={stop}>
                Stop live view
              </Button>
            </div>
            {live.isError ? (
              <p role="alert" className="m-0 text-sm text-destructive">
                {ga4ErrorMessage(live.error)}
              </p>
            ) : null}
            {!live.data && live.isFetching ? (
              <Skeleton className="h-40 w-full" />
            ) : null}
            {live.data ? (
              <div className="flex flex-wrap gap-4">
                <PeopleList
                  title="By page"
                  keyLabel="Page"
                  rows={live.data.pages}
                  className="flex-[2_1_320px]"
                />
                <PeopleList
                  title="By device"
                  keyLabel="Device"
                  rows={live.data.devices.map((row) => ({
                    ...row,
                    name: deviceLabel(row.name),
                  }))}
                  className="flex-[1_1_240px]"
                />
              </div>
            ) : null}
          </>
        )}
      </div>
    </CardShell>
  );
}

function PeopleList({
  title,
  keyLabel,
  rows,
  className,
}: {
  title: string;
  keyLabel: string;
  rows: Array<{ name: string; people: number }>;
  className: string;
}) {
  const most = Math.max(1, ...rows.map((row) => row.people));
  return (
    <div
      className={`flex min-w-0 flex-col gap-2 rounded-lg border border-border px-4 py-3 ${className}`}
    >
      <h3 className="m-0 text-[15px] font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">
          No one in the last 30 minutes.
        </p>
      ) : (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-[13px] text-muted-foreground">
              <th className="py-1 text-left font-normal">{keyLabel}</th>
              <th className="py-1 text-right font-normal">People</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td className="max-w-0 py-1.5 pr-3">
                  <span className="block truncate" title={row.name}>
                    {row.name || "(not set)"}
                  </span>
                  <span
                    aria-hidden
                    className="mt-1 block h-1.5 rounded-full bg-info/40"
                    style={{ width: `${(row.people / most) * 100}%` }}
                  />
                </td>
                <td className="w-16 py-1.5 text-right tabular-nums">
                  {row.people.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
