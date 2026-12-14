import { useAnalyzeWithSam } from "@/client/features/sam/SamInsight";
import { Card, CardContent } from "@/client/components/ui/card";
import { BiggestChangesCard } from "@/client/features/search-performance/SearchPerformanceChanges";
import { SearchPerformanceChart } from "@/client/features/search-performance/SearchPerformanceChart";
import type { Report } from "@/client/features/search-performance/SearchPerformanceColumns";
import type {
  DetailSelection,
  FilterInput,
} from "@/client/features/search-performance/searchPerformanceQueries";

/**
 * The part of the page above the tables: the metric chart and the biggest
 * changes against the previous period.
 */
export function SearchPerformanceOverview({
  projectId,
  report,
  filterInput,
  hasQueries,
  showPosition,
  isPlaceholderData,
  onSelect,
}: {
  projectId: string;
  report: Report;
  filterInput: FilterInput;
  /** Only overall web search reports queries. */
  hasQueries: boolean;
  /** Discover, Google News and AI search report no position. */
  showPosition: boolean;
  /** The previous filters' report is still on screen while the next loads. */
  isPlaceholderData: boolean;
  onSelect: (selection: DetailSelection) => void;
}) {
  const analyze = useAnalyzeWithSam("Performance");
  return (
    <>
      <Card
        size="lg"
        className={`transition-opacity ${isPlaceholderData ? "opacity-50" : ""}`}
      >
        <CardContent className="space-y-3">
          {analyze.button ? (
            <div className="flex justify-end">{analyze.button}</div>
          ) : null}
          {analyze.insight}
          <SearchPerformanceChart
            // A view without position drops that metric.
            key={showPosition ? "pos" : "no-pos"}
            totals={report.totals}
            prevTotals={report.prevTotals}
            trend={report.trend}
            prevTrend={report.prevTrend}
            showPosition={showPosition}
          />
        </CardContent>
      </Card>
      <BiggestChangesCard
        projectId={projectId}
        filterInput={filterInput}
        hasQueries={hasQueries}
        showPosition={showPosition}
        comparedWith={`Compared with ${report.range.prevStartDate} to ${report.range.prevEndDate}`}
        onSelect={onSelect}
      />
    </>
  );
}
