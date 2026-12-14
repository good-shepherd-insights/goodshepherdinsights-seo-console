import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryState } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  getLighthouseChoices,
  runLighthousePages,
} from "@/serverFunctions/audit";
import { pagePath, plural } from "./auditReportFormat";
import { Section } from "./parts";

type Choices = Awaited<ReturnType<typeof getLighthouseChoices>>;

/** Rows drawn at once; a filter finds the rest. */
const SHOWN_ROWS = 100;

/** "Lighthouse test: choose your pages" on a finished audit. */
export function LighthousePicker({
  auditRef,
  canonicalHost,
}: {
  auditRef: { projectId: string; auditId: string };
  canonicalHost: string;
}) {
  const queryClient = useQueryClient();
  const choicesQuery = useQuery({
    queryKey: ["audit-lighthouse-choices", auditRef],
    queryFn: () => getLighthouseChoices({ data: auditRef }),
    refetchInterval: (query) => (query.state.data?.running ? 5000 : false),
  });

  // New results land a wave at a time: refresh the scores beside the picker.
  const done = choicesQuery.data?.testedIds.length;
  const seen = useRef(done);
  useEffect(() => {
    if (done === undefined || done === seen.current) return;
    seen.current = done;
    for (const key of [
      "audit-results",
      "audit-report-overview",
      "audit-speed-causes",
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [done, queryClient]);

  return (
    <Section
      title="Lighthouse test: choose your pages"
      note={
        choicesQuery.data
          ? `Pick pages from this audit's crawl. Each page is tested on phone and desktop. Pages already tested keep their scores. Your plan allows up to ${choicesQuery.data.limit} pages per audit.`
          : undefined
      }
    >
      <QueryState
        query={choicesQuery}
        errorFallback="Could not load this audit's pages"
      >
        {(choices) => (
          <Picker
            key={choices.testedIds.length}
            auditRef={auditRef}
            canonicalHost={canonicalHost}
            choices={choices}
            onStarted={() => void choicesQuery.refetch()}
          />
        )}
      </QueryState>
    </Section>
  );
}

function Picker({
  auditRef,
  canonicalHost,
  choices,
  onStarted,
}: {
  auditRef: { projectId: string; auditId: string };
  canonicalHost: string;
  choices: Choices;
  onStarted: () => void;
}) {
  const { pages, limit, running } = choices;
  const tested = new Set(choices.testedIds);
  // An audit with nothing tested yet starts on the sample.
  const [picked, setPicked] = useState<Set<string>>(
    () =>
      new Set(
        tested.size === 0 ? choices.sampleIds.slice(0, limit) : undefined,
      ),
  );
  const [query, setQuery] = useState("");
  const [capNote, setCapNote] = useState("");
  const start = useMutation({
    mutationFn: () =>
      runLighthousePages({ data: { ...auditRef, pageIds: [...picked] } }),
    onSuccess: () => {
      setPicked(new Set());
      onStarted();
    },
  });

  if (pages.length === 0) {
    return (
      <p className="text-muted-foreground">
        This audit loaded no pages Lighthouse can test.
      </p>
    );
  }

  const room = limit - tested.size;
  const path = (url: string) => pagePath(url, canonicalHost);
  const needle = query.trim().toLowerCase();
  const matching = pages.filter((page) =>
    `${path(page.url)} ${page.template}`.toLowerCase().includes(needle),
  );
  const pick = (ids: string[], from = picked) => {
    const next = new Set(from);
    let skipped = 0;
    for (const id of ids) {
      if (tested.has(id) || next.has(id)) continue;
      if (next.size < room) next.add(id);
      else skipped++;
    }
    setPicked(next);
    setCapNote(
      skipped > 0
        ? `Selected up to ${limit} pages. ${plural(skipped, "more page")} matched, but your plan allows ${limit} per audit.`
        : "",
    );
  };
  const toggle = (id: string) => {
    if (picked.has(id)) {
      const next = new Set(picked);
      next.delete(id);
      setPicked(next);
      setCapNote("");
    } else pick([id]);
  };
  const selected = tested.size + picked.size;

  return (
    <>
      {running ? (
        <p role="status" className="text-sm">
          Testing now: {running.done} of {running.total} checks done. New scores
          show here as each page finishes.
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-[2_1_260px] flex-col gap-1.5 text-sm text-muted-foreground">
          Filter pages
          <Input
            className="h-11"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <Button
          variant="outline"
          className="h-11"
          disabled={Boolean(running)}
          onClick={() => pick(matching.map((page) => page.id))}
        >
          {needle ? `Select all ${matching.length} shown` : "Select all"}
        </Button>
        <Button
          variant="outline"
          className="h-11"
          disabled={Boolean(running)}
          onClick={() => pick(choices.sampleIds, new Set())}
        >
          Sample only
        </Button>
        <Button
          variant="outline"
          className="h-11"
          disabled={Boolean(running)}
          onClick={() => {
            setPicked(new Set());
            setCapNote("");
          }}
        >
          Clear
        </Button>
        <p
          aria-live="polite"
          className={`ml-auto flex min-h-11 items-center text-sm ${selected >= limit ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`}
        >
          {selected} of {limit} pages selected
        </p>
      </div>
      {capNote ? (
        <p role="status" className="text-sm text-amber-600 dark:text-amber-400">
          {capNote}
        </p>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse">
          <thead>
            <tr className="text-left text-[13px] text-muted-foreground">
              <th className="w-11 py-1 font-normal">
                <span className="sr-only">Test</span>
              </th>
              <th className="py-1 pr-3.5 font-normal">Page</th>
              <th className="py-1 pr-3.5 font-normal">Template</th>
              <th className="py-1 font-normal">Lighthouse</th>
            </tr>
          </thead>
          <tbody>
            {matching.slice(0, SHOWN_ROWS).map((page) => {
              const done = tested.has(page.id);
              const on = done || picked.has(page.id);
              return (
                <tr
                  key={page.id}
                  className={`border-t border-border ${on && !done ? "bg-accent/50" : ""}`}
                >
                  <td className="py-0">
                    <label className="flex size-11 items-center justify-center">
                      <Checkbox
                        checked={on}
                        disabled={done || Boolean(running)}
                        onCheckedChange={() => toggle(page.id)}
                        aria-label={`${done ? "Tested" : "Test"} ${path(page.url)}`}
                      />
                    </label>
                  </td>
                  <td className="py-2 pr-3.5 break-all">{path(page.url)}</td>
                  <td className="py-2 pr-3.5 text-sm text-muted-foreground">
                    {page.template}
                  </td>
                  <td
                    className={`py-2 text-sm ${done ? "text-emerald-700 dark:text-emerald-400" : on ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`}
                  >
                    {done ? "Tested" : on ? "Will be tested" : "Not tested"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {matching.length > SHOWN_ROWS ? (
        <p className="text-sm text-muted-foreground">
          Showing {SHOWN_ROWS} of {matching.length} pages. Filter to find the
          rest.
        </p>
      ) : null}
      {matching.length === 0 ? (
        <p className="text-muted-foreground">
          No crawled pages match "{query}".
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3.5 pt-1.5">
        <Button
          className="h-11"
          disabled={picked.size === 0 || Boolean(running)}
          pending={start.isPending}
          onClick={() => start.mutate()}
        >
          {picked.size > 0
            ? `Test ${plural(picked.size, "new page")}`
            : "Pick pages to test"}
        </Button>
        <span className="text-sm text-muted-foreground">
          {picked.size > 0
            ? `${picked.size * 2} checks: phone and desktop for each page.`
            : "Tested pages keep their results."}
        </span>
      </div>
      {start.error ? (
        <p role="alert" className="text-sm text-destructive">
          {getStandardErrorMessage(
            start.error,
            "Could not start the Lighthouse test",
          )}
        </p>
      ) : null}
    </>
  );
}
