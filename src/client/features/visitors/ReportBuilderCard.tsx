import { useMutation } from "@tanstack/react-query";
import {
  Check,
  FileText,
  Flag,
  LogIn,
  Table2,
  Timer,
  User,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { CardShell } from "@/client/components/CardShell";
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
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/client/components/ui/toggle-group";
import {
  deviceLabel,
  ga4ErrorMessage,
  METRIC_LABELS,
  SPLIT_LABELS,
} from "@/client/features/visitors/visitorsLabels";
import { runGa4BuilderReport } from "@/serverFunctions/ga4";
import {
  GA4_BUILDER_DAYS,
  GA4_BUILDER_METRICS,
  GA4_BUILDER_SPLITS,
  type Ga4BuilderReport,
} from "@/shared/ga4";

const METRIC_ICONS: Record<Ga4BuilderReport["metrics"][number], LucideIcon> = {
  totalUsers: User,
  sessions: LogIn,
  engagedSessions: Timer,
  keyEvents: Flag,
  screenPageViews: FileText,
};

const choiceClass =
  "h-11 rounded-lg border border-border px-3.5 text-sm text-muted-foreground aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-foreground";

/** "Visitors and visits", "Visitors, visits and page views". */
function listWords(labels: string[]): string {
  const words = labels.map((label, index) =>
    index === 0 ? label : label.toLowerCase(),
  );
  return words.length < 2
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

function cellValue(splitBy: Ga4BuilderReport["splitBy"], value: string) {
  if (splitBy === "deviceCategory") return deviceLabel(value);
  if (splitBy === "date") {
    return new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }
  return value || "(not set)";
}

/** Pick metrics, a split and dates; nothing is read until Run. */
export function ReportBuilderCard({
  projectId,
  property,
}: {
  projectId: string;
  property: string;
}) {
  const [metrics, setMetrics] = useState<Ga4BuilderReport["metrics"]>([
    "totalUsers",
    "sessions",
  ]);
  const [splitBy, setSplitBy] = useState<Ga4BuilderReport["splitBy"]>("date");
  const [days, setDays] = useState<Ga4BuilderReport["days"]>(28);
  const abort = useRef<AbortController | null>(null);
  const report = useMutation({
    mutationFn: (input: Ga4BuilderReport) => {
      abort.current = new AbortController();
      return runGa4BuilderReport({
        data: { projectId, ...input },
        signal: abort.current.signal,
      });
    },
  });
  // A new choice clears the old results, as the summary now describes it.
  const choose = (apply: () => void) => {
    abort.current?.abort();
    report.reset();
    apply();
  };
  const cancel = () => choose(() => {});

  const rowWord = SPLIT_LABELS[splitBy].row;
  const summary =
    metrics.length > 0
      ? `${listWords(metrics.map((metric) => METRIC_LABELS[metric].label))} by ${rowWord}, last ${days} days`
      : "Nothing picked to count yet";
  const running = report.isPending;
  const result = report.data;

  return (
    <CardShell title="Build a report">
      <div className="flex flex-col gap-5">
        <p className="-mt-2 mb-0 text-sm text-muted-foreground">
          Choose what to count and how to split it. Free to run as often as you
          like.
        </p>

        <div className="flex flex-col gap-2.5">
          <h3 id="count-h" className="m-0 text-[15px] font-medium">
            What to count{" "}
            <span className="text-sm font-normal text-muted-foreground">
              · pick one or more
            </span>
          </h3>
          <ToggleGroup
            multiple
            aria-labelledby="count-h"
            value={metrics}
            onValueChange={(next) =>
              choose(() =>
                setMetrics(
                  GA4_BUILDER_METRICS.filter((metric) => next.includes(metric)),
                ),
              )
            }
            className="grid w-full grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2.5"
          >
            {GA4_BUILDER_METRICS.map((metric) => {
              const Icon = METRIC_ICONS[metric];
              return (
                <ToggleGroupItem
                  key={metric}
                  value={metric}
                  className="group/tile flex h-auto min-h-28 flex-col items-start justify-start gap-1 rounded-lg border border-border px-3.5 py-3 text-left whitespace-normal aria-pressed:border-primary aria-pressed:bg-muted"
                >
                  <span className="flex w-full items-center justify-between">
                    <Icon className="size-5" aria-hidden />
                    <Check
                      className="hidden size-4 text-primary group-aria-pressed/tile:block"
                      aria-hidden
                    />
                  </span>
                  <span className="text-[15px] font-medium">
                    {METRIC_LABELS[metric].label}
                  </span>
                  <span className="text-[13px] text-muted-foreground">
                    {METRIC_LABELS[metric].detail}
                  </span>
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <div className="flex min-w-0 flex-col gap-2.5">
            <h3 id="by-h" className="m-0 text-[15px] font-medium">
              Split by
            </h3>
            <ToggleGroup
              aria-labelledby="by-h"
              value={[splitBy]}
              onValueChange={(next) => {
                // A press on the active item empties the group. Keep one on.
                const picked = GA4_BUILDER_SPLITS.find((s) => s === next[0]);
                if (picked) choose(() => setSplitBy(picked));
              }}
              className="flex-wrap"
            >
              {GA4_BUILDER_SPLITS.map((split) => (
                <ToggleGroupItem
                  key={split}
                  value={split}
                  className={choiceClass}
                >
                  {SPLIT_LABELS[split].label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="flex min-w-0 flex-col gap-2.5">
            <h3 id="range-h" className="m-0 text-[15px] font-medium">
              Dates
            </h3>
            <ToggleGroup
              aria-labelledby="range-h"
              value={[String(days)]}
              onValueChange={(next) => {
                const picked = GA4_BUILDER_DAYS.find(
                  (d) => String(d) === next[0],
                );
                if (picked) choose(() => setDays(picked));
              }}
              className="flex-wrap"
            >
              {GA4_BUILDER_DAYS.map((count) => (
                <ToggleGroupItem
                  key={count}
                  value={String(count)}
                  className={choiceClass}
                >
                  {count} days
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-t border-border pt-3.5">
          <Button
            size="lg"
            disabled={metrics.length === 0 || running}
            onClick={() => report.mutate({ metrics, splitBy, days })}
          >
            {running ? "Running" : "Run"}
          </Button>
          <span
            aria-live="polite"
            className={
              metrics.length === 0
                ? "text-sm text-warning"
                : "text-sm text-muted-foreground"
            }
          >
            {metrics.length === 0
              ? "Pick at least one thing to count."
              : `Free. Reads Google Analytics for ${property}.`}
          </span>
        </div>

        <section
          aria-labelledby="res-h"
          className="flex min-w-0 flex-col gap-2.5"
        >
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h3 id="res-h" className="m-0 text-[15px] font-medium">
              Results
            </h3>
            <span className="text-sm text-muted-foreground">{summary}</span>
          </div>

          {running ? (
            <>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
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
                <Button variant="outline" className="ml-auto" onClick={cancel}>
                  Cancel
                </Button>
              </div>
              <Skeleton className="h-64 w-full" />
            </>
          ) : report.isError ? (
            <p role="alert" className="m-0 text-sm text-destructive">
              {ga4ErrorMessage(report.error)}
            </p>
          ) : result ? (
            <>
              {result.warnings.map((warning) => (
                <p key={warning} className="m-0 text-sm text-warning">
                  {warning}
                </p>
              ))}
              {result.rows.length === 0 ? (
                <p className="m-0 text-sm text-muted-foreground">
                  Google Analytics has nothing for these dates.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {SPLIT_LABELS[result.splitBy].label}
                      </TableHead>
                      {result.metrics.map((metric) => (
                        <TableHead key={metric} className="text-right">
                          {METRIC_LABELS[metric].label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.rows.map((row) => (
                      <TableRow key={row.value}>
                        <TableCell className="max-w-96 truncate">
                          {cellValue(result.splitBy, row.value)}
                        </TableCell>
                        {result.metrics.map((metric) => (
                          <TableCell
                            key={metric}
                            className="text-right tabular-nums"
                          >
                            {row.metrics[metric]?.toLocaleString() ?? "–"}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-5 py-9 text-center">
              <Table2 className="size-10 text-muted-foreground" aria-hidden />
              <strong className="font-medium">
                Pick what to count and press Run
              </strong>
              <span className="max-w-xl text-muted-foreground">
                The table shows one row for each {rowWord}, with a column for
                each thing you count. Nothing is read until you press Run.
              </span>
            </div>
          )}
        </section>
      </div>
    </CardShell>
  );
}
