import { AnalysisService } from "@/server/features/analyses/AnalysisService";
import { Table, Tiles } from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import { analysisIdSchema, ANALYSES } from "@/shared/analyses";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Ready-made analysis blocks: the same result as the dashboard card, read
 * from the saved Google history when the report is made. Each finding names
 * the saved data behind it.
 */

export async function analysisBlock(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const id = analysisIdSchema.parse(block.type.replace(/^analysis_/, ""));
  const result = await ctx.once(`analysis:${id}`, () =>
    AnalysisService.run(ctx.project.id, id),
  );
  if (result.status === "no_history") return empty(result.message);
  const name = ANALYSES[id].name;
  return {
    state: "ready",
    date: ctx.now,
    title: name,
    caption: result.period,
    splits: true,
    facts: result.findings.map(
      (finding) => `${name}: ${finding.text} (${finding.source})`,
    ),
    method: {
      label: name,
      detail: `${result.period}, from the Search Console and Google Analytics history saved each day`,
    },
    body: (
      <>
        {result.tiles.length ? (
          <Tiles
            tiles={result.tiles.map((tile) => ({
              label: tile.label,
              value: tile.value,
              change: { rest: tile.detail },
            }))}
          />
        ) : null}
        <ul className="lst">
          {result.findings.map((finding) => (
            <li key={finding.text}>
              {finding.text} <span className="cap">{finding.source}</span>
            </li>
          ))}
        </ul>
        {result.tables.map((table) =>
          table.rows.length ? (
            <div key={table.title}>
              <h4>{table.title}</h4>
              <Table
                rows={table.rows}
                columns={table.columns.map((column, index) => ({
                  header: column.header,
                  right: column.right,
                  cell: (row: string[]) => row[index],
                }))}
              />
            </div>
          ) : null,
        )}
        {result.limits.map((limit) => (
          <p key={limit} className="cap">
            {limit}
          </p>
        ))}
      </>
    ),
  };
}
