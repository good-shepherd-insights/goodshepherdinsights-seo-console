/* eslint-disable max-lines -- one card per tool, colocated */
import { useState } from "react";
import { areaLabel } from "@/client/features/keywords/page/KeywordAreaField";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Gauge, Link2, Play, Search, Users } from "lucide-react";
import { CardShell } from "@/client/components/CardShell";
import { EmptyState } from "@/client/components/EmptyState";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import { ScoreBadge } from "@/client/components/table/ScoreBadge";
import {
  IntentBadge,
  INTENT_LABELS,
} from "@/client/features/keywords/components/IntentBadge";
import {
  formatCompactNumber,
  formatNumber,
} from "@/client/features/keywords/utils";
import { formatDecimal } from "@/client/features/backlinks/backlinksPageUtils";
import { MetricRow } from "@/client/features/dashboard/DashboardMetrics";
import { LocationChipSelect } from "@/client/components/LocationSelect";
import { KeywordAreaField } from "@/client/features/keywords/page/KeywordAreaField";
import { usePreferredKeywordLocation } from "@/client/features/keywords/hooks/usePreferredKeywordLocation";
import { useKeywordArea } from "@/client/features/keywords/hooks/useKeywordArea";
import {
  cardTableClass,
  formatDay,
  formatRunDay,
  formatRunTime,
  LastRunLine,
  openToolClass,
  ToolNotRun,
} from "@/client/features/dashboard/cardParts";
import { LOCATION_OPTIONS } from "@/shared/keyword-locations";
import {
  RESEARCH_SCOPE_LABELS,
  researchScopeSchema,
} from "@/shared/researchScope";
import type { KeywordIntent } from "@/types/keywords";
import type { DashboardToolRuns } from "@/server/features/dashboard/services/DashboardToolRunService";

type Run = NonNullable<DashboardToolRuns["keywordResearch"]>;

const countryName = (code: number | null) =>
  code == null
    ? null
    : (LOCATION_OPTIONS.find((option) => option.code === code)?.label ?? null);

const scopeOf = (run: { scope: string | null }) =>
  researchScopeSchema.safeParse(run.scope).data;

const isIntent = (value: string | null): value is KeywordIntent =>
  value != null && Object.hasOwn(INTENT_LABELS, value);

const numberCell = "text-right tabular-nums";

export function KeywordResearchCard({
  projectId,
  run,
}: {
  projectId: string;
  run: Run | null;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const { preferredLocationCode } = usePreferredKeywordLocation(projectId);
  const area = useKeywordArea(projectId).data;
  // Starts in the project's last search area (or the business's state); the
  // pickers change it for the next search.
  const [picked, setPicked] = useState<{ loc: number; locName?: string }>();
  const loc = picked?.loc ?? area?.locationCode ?? preferredLocationCode;
  const locName = picked ? picked.locName : (area?.locationName ?? undefined);
  const location = run
    ? {
        loc: run.locationCode ?? undefined,
        locName: run.locationName ?? undefined,
      }
    : {};
  return (
    <CardShell
      title="Keyword research"
      sam="Keyword research"
      icon={<Search className="size-5" />}
      action={
        <Link
          to="/p/$projectId/keywords"
          params={{ projectId }}
          search={run ? { q: run.target, ...location } : {}}
          className={openToolClass}
          aria-label="Open Keyword research"
          title="Open Keyword research"
        >
          <ArrowUpRight />
        </Link>
      }
    >
      {run ? (
        <LastRunLine
          parts={[
            `Last run ${formatRunDay(run.ranAt)}`,
            `“${run.target}”`,
            run.locationName
              ? areaLabel(run.locationName)
              : countryName(run.locationCode),
            run.resultCount == null
              ? null
              : `${formatNumber(run.resultCount)} keywords`,
          ]}
        />
      ) : null}
      {/* Searching opens Keyword research with the query; nothing runs here. */}
      <form
        className="mb-4 flex flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          const q = query.trim();
          if (!q) return;
          void navigate({
            to: "/p/$projectId/keywords",
            params: { projectId },
            search: { q, loc, locName },
          });
        }}
      >
        <div className="flex gap-2.5">
          <Input
            aria-label="Keywords"
            placeholder="Enter a keyword"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button type="submit">Search</Button>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <LocationChipSelect
            value={loc}
            // An area belongs to one country.
            onChange={(code) => setPicked({ loc: code })}
          />
          <KeywordAreaField
            projectId={projectId}
            locationCode={loc}
            value={locName}
            onChange={(name) => setPicked({ loc, locName: name })}
          />
        </div>
      </form>
      {run?.rows.length ? (
        <Table className={cardTableClass}>
          <TableHeader>
            <TableRow>
              <TableHead>Keyword</TableHead>
              <TableHead className="text-right">Volume</TableHead>
              <TableHead className="text-right">CPC</TableHead>
              <TableHead className="text-right">Score</TableHead>
              <TableHead>Intent</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {run.rows.map((row, position) => (
              <TableRow key={position}>
                <TableCell className="font-medium">{row.label}</TableCell>
                <TableCell className={numberCell}>
                  {formatNumber(row.searchVolume)}
                </TableCell>
                <TableCell className={numberCell}>
                  {row.cpc == null ? "-" : `$${row.cpc.toFixed(2)}`}
                </TableCell>
                <TableCell className="text-right">
                  <ScoreBadge value={row.keywordDifficulty} />
                </TableCell>
                <TableCell>
                  {isIntent(row.intent) ? (
                    <IntentBadge intent={row.intent} />
                  ) : (
                    "-"
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : run ? null : (
        <ToolNotRun
          icon={Search}
          tool="Keyword research"
          description="Search a keyword above to see its volume, CPC and related keywords here."
          link={<Link to="/p/$projectId/keywords" params={{ projectId }} />}
        />
      )}
    </CardShell>
  );
}

function domainSearch(run: DashboardToolRuns["domainOverview"]) {
  return run
    ? {
        domain: run.target,
        scope: scopeOf(run),
        loc: run.locationCode ?? undefined,
      }
    : {};
}

export function DomainOverviewCard({
  projectId,
  run,
}: {
  projectId: string;
  run: DashboardToolRuns["domainOverview"];
}) {
  const scope = run && scopeOf(run);
  return (
    <CardShell
      title="Domain overview"
      sam="Domain overview"
      icon={<Gauge className="size-5" />}
      action={
        <Link
          to="/p/$projectId/domain"
          params={{ projectId }}
          search={domainSearch(run)}
          className={openToolClass}
          aria-label="Open Domain overview"
          title="Open Domain overview"
        >
          <ArrowUpRight />
        </Link>
      }
    >
      {run ? (
        <>
          <LastRunLine
            parts={[
              `Last run ${formatRunDay(run.ranAt)}`,
              run.target,
              scope ? RESEARCH_SCOPE_LABELS[scope] : null,
              countryName(run.locationCode),
            ]}
          />
          <div className="flex flex-col gap-4">
            <MetricRow
              metrics={[
                {
                  label: "Estimated organic traffic",
                  value: formatNumber(run.organicTraffic),
                },
                {
                  label: "Organic keywords",
                  value: formatNumber(run.organicKeywords),
                },
              ]}
            />
            {run.rows.length ? (
              <Table className={cardTableClass}>
                <TableHeader>
                  <TableRow>
                    <TableHead>Top keyword</TableHead>
                    <TableHead className="text-right">Rank</TableHead>
                    <TableHead className="text-right">Volume</TableHead>
                    <TableHead className="text-right">Traffic</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {run.rows.map((row, position) => (
                    <TableRow key={position}>
                      <TableCell className="font-medium">{row.label}</TableCell>
                      <TableCell className={numberCell}>
                        {row.rank ?? "-"}
                      </TableCell>
                      <TableCell className={numberCell}>
                        {formatNumber(row.searchVolume)}
                      </TableCell>
                      <TableCell className={numberCell}>
                        {formatNumber(row.traffic)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </div>
        </>
      ) : (
        <ToolNotRun
          icon={Gauge}
          tool="Domain overview"
          description="Look up a website to see its organic traffic and top keywords here."
          link={<Link to="/p/$projectId/domain" params={{ projectId }} />}
        />
      )}
    </CardShell>
  );
}

export function CompetitorsCard({
  projectId,
  competitors,
}: {
  projectId: string;
  competitors: DashboardToolRuns["competitors"];
}) {
  // The project's own site is not a competitor.
  const rivals = competitors.filter((entry) => !entry.isProject);
  return (
    <CardShell
      title="Competitors"
      sam="Competitors"
      icon={<Users className="size-5" />}
      action={
        <Link
          to="/p/$projectId/competitors"
          params={{ projectId }}
          className={openToolClass}
          aria-label="Open Competitors"
          title="Open Competitors"
        >
          <ArrowUpRight />
        </Link>
      }
    >
      {rivals.length ? (
        <>
          <LastRunLine
            parts={[
              "Latest Domain overview run for each competitor in Context",
            ]}
          />
          <Table className={cardTableClass}>
            <TableHeader>
              <TableRow>
                <TableHead>Competitor</TableHead>
                <TableHead className="text-right">Organic traffic</TableHead>
                <TableHead className="text-right">Keywords</TableHead>
                <TableHead className="text-right">Last run</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rivals.map((entry) => (
                <TableRow key={entry.domain}>
                  <TableCell className="font-medium">
                    {entry.run ? (
                      <Link
                        to="/p/$projectId/domain"
                        params={{ projectId }}
                        search={domainSearch(entry.run)}
                        className="underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground"
                      >
                        {entry.domain}
                      </Link>
                    ) : (
                      entry.domain
                    )}
                  </TableCell>
                  {entry.run ? (
                    <>
                      <TableCell className={numberCell}>
                        {formatNumber(entry.run.organicTraffic)}
                      </TableCell>
                      <TableCell className={numberCell}>
                        {formatNumber(entry.run.organicKeywords)}
                      </TableCell>
                      <TableCell className={numberCell}>
                        {formatDay(entry.run.ranAt)}
                      </TableCell>
                    </>
                  ) : (
                    <TableCell colSpan={3} className="text-right">
                      <span className="mr-3 text-muted-foreground">
                        No runs yet
                      </span>
                      <Link
                        to="/p/$projectId/domain"
                        params={{ projectId }}
                        search={{ domain: entry.domain }}
                        className={openToolClass}
                        aria-label="Run Domain overview"
                        title="Run Domain overview"
                      >
                        <Play />
                      </Link>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      ) : (
        <EmptyState
          variant="plain"
          icon={Users}
          title="No competitors yet"
          description="Add competitors in Context, then look each one up in Domain overview to compare them here."
          action={
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <Link to="/p/$projectId/context" params={{ projectId }} />
              }
            >
              Add competitors
            </Button>
          }
        />
      )}
    </CardShell>
  );
}

export function BacklinksCard({
  projectId,
  run,
}: {
  projectId: string;
  run: DashboardToolRuns["backlinks"];
}) {
  const scope = run && scopeOf(run);
  const snapshot = run?.snapshot;
  return (
    <CardShell
      title="Backlinks"
      sam="Backlinks"
      icon={<Link2 className="size-5" />}
      action={
        <Link
          to="/p/$projectId/backlinks"
          params={{ projectId }}
          search={run ? { target: run.target, scope: scope ?? undefined } : {}}
          className={openToolClass}
          aria-label="Open Backlinks"
          title="Open Backlinks"
        >
          <ArrowUpRight />
        </Link>
      }
    >
      {run ? (
        <>
          <LastRunLine
            parts={[
              `Last run ${formatRunTime(run.ranAt)}`,
              run.target,
              scope ? RESEARCH_SCOPE_LABELS[scope] : null,
            ]}
          />
          <div className="flex flex-col gap-4">
            {snapshot ? (
              <MetricRow
                metrics={[
                  {
                    label: "Backlinks",
                    value: formatCompactNumber(snapshot.backlinks),
                  },
                  {
                    label: "Referring domains",
                    value: formatCompactNumber(snapshot.referringDomains),
                  },
                  { label: "Rank", value: formatNumber(snapshot.rank) },
                  {
                    label: "Backlink spam score",
                    value: formatDecimal(snapshot.backlinksSpamScore),
                  },
                ]}
              />
            ) : null}
            {run.rows.length ? (
              <Table className={cardTableClass}>
                <TableHeader>
                  <TableRow>
                    <TableHead>Referring domain</TableHead>
                    <TableHead className="text-right">Backlinks</TableHead>
                    <TableHead className="text-right">Rank</TableHead>
                    <TableHead className="text-right">Spam</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {run.rows.map((row, position) => (
                    <TableRow key={position}>
                      <TableCell className="font-medium">{row.label}</TableCell>
                      <TableCell className={numberCell}>
                        {formatNumber(row.backlinks)}
                      </TableCell>
                      <TableCell className={numberCell}>
                        {formatNumber(row.rank)}
                      </TableCell>
                      <TableCell className={numberCell}>
                        {formatDecimal(row.spamScore)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </div>
        </>
      ) : (
        <ToolNotRun
          icon={Link2}
          tool="Backlinks"
          description="Check a website's backlinks to see its link counts and top referring domains here."
          link={<Link to="/p/$projectId/backlinks" params={{ projectId }} />}
        />
      )}
    </CardShell>
  );
}
