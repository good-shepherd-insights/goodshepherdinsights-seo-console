/* eslint-disable max-lines -- block rendering dispatch stays in one place */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { REPORT_CSS } from "@/server/features/reports/blocks/css";
import { fullDay, longDay } from "@/server/features/reports/blocks/format";
import { LOADERS } from "@/server/features/reports/blocks/registry";
import {
  coverRange,
  SAM_LINE,
} from "@/server/features/reports/blocks/textBlocks";
import type {
  ReportContext,
  Resolved,
} from "@/server/features/reports/blocks/types";
import {
  COMPANY_NAME,
  LOGO_ALT,
  LOGO_PATH,
  PRODUCT_WORDMARK,
  SECONDARY_DOMAIN,
} from "@/shared/branding";
import { REPORT_BLOCKS, type ReportBlock } from "@/shared/report-blocks";

/*
 * A block list plus a project gives the report page in the Waypoint shell:
 * Header, Title, the blocks in order, the appendix, Footer. The same page is
 * the saved report, its share link and, printed, its US Letter PDF.
 */

export type ResolvedBlock = {
  block: ReportBlock;
  resolved: Resolved;
  children: ResolvedBlock[];
};

const HIDDEN = new Set(["empty", "not_connected"]);
const DERIVED = new Set([
  "summary",
  "methods",
  "toc",
  "cover",
  "branding",
  "kpi",
]);

async function resolveOne(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<ResolvedBlock> {
  const children = await Promise.all(
    (block.children ?? []).map((child) => resolveOne(child, ctx)),
  );
  if (
    DERIVED.has(block.type) ||
    block.type === "columns" ||
    block.type === "grid"
  ) {
    return { block, resolved: { state: "ready" }, children };
  }
  const loader = LOADERS[block.type];
  try {
    const resolved = loader
      ? await loader(block, ctx)
      : { state: "empty" as const, missing: "This block isn't available yet." };
    return { block, resolved, children };
  } catch (error) {
    console.error(`report-block.${block.type} failed:`, error);
    return {
      block,
      resolved: { state: "empty", missing: "This block couldn't be read." },
      children,
    };
  }
}

const flat = (list: ResolvedBlock[]): ResolvedBlock[] =>
  list.flatMap((item) => [item, ...flat(item.children)]);

const shown = (item: ResolvedBlock) => !HIDDEN.has(item.resolved.state);

/** Resolves every block, then the ones built from the others. */
export async function resolveBlocks(
  blocks: ReportBlock[],
  ctx: ReportContext,
): Promise<ResolvedBlock[]> {
  const resolved = await Promise.all(
    blocks.map((block) => resolveOne(block, ctx)),
  );
  const all = flat(resolved).filter(shown);
  const methods = dedupe(
    all.flatMap((item) => (item.resolved.method ? [item.resolved.method] : [])),
  );
  const dates = all.flatMap((item) =>
    item.resolved.date ? [item.resolved.date] : [],
  );
  const headlines = all.flatMap((item) => item.resolved.headline ?? []);
  const headings = all
    .filter(
      (item) =>
        item.block.type === "subheading" || item.block.type === "heading",
    )
    .map((item) => item.block.title ?? "")
    .filter(Boolean);

  for (const item of flat(resolved)) {
    const { block } = item;
    if (block.type === "kpi") {
      const source = block.options?.source ?? "rank";
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- checked against REPORT_BLOCKS on the next line
      const type = `${source}_kpis` as ReportBlock["type"];
      const loader = REPORT_BLOCKS[type] ? LOADERS[type] : undefined;
      item.resolved = loader
        ? await loader({ ...block, type }, ctx).catch(() => ({
            state: "empty" as const,
          }))
        : {
            state: "empty",
            missing: "Pick where the tile's number comes from.",
          };
    }
    if (block.type === "summary") {
      const text = ctx.texts.get(block.id)?.text?.trim() || "";
      const numbers = headlines.slice(0, 3);
      if (!text && !ctx.preview) {
        item.resolved = {
          state: "empty",
          missing: "SAM hasn't written the summary yet.",
        };
      } else {
        item.resolved = {
          state: "ready",
          bare: !block.title,
          body: (
            <div className={numbers.length ? "exec" : undefined}>
              <div className="prose">
                {text ? (
                  <>
                    {text.split(/\n{2,}/).map((part, i) => (
                      <p className="para" key={i}>
                        {part}
                      </p>
                    ))}
                    <p className="cap">{SAM_LINE}</p>
                  </>
                ) : (
                  <p className="ph">
                    SAM writes this when the report is made
                    {block.prompt ? `: ${block.prompt}` : "."}
                  </p>
                )}
              </div>
              {numbers.length ? (
                <ul>
                  {numbers.map((n) => (
                    <li key={n.label}>
                      <b>{n.value}</b>
                      {n.label}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ),
        };
      }
    }
    if (block.type === "methods") {
      item.resolved = methods.length
        ? {
            state: "ready",
            title: block.title || "Methods and sources",
            body: (
              <div className="meth">
                {methods.map((m) => (
                  <MethodRow
                    key={`${m.label}${m.detail}`}
                    label={m.label}
                    detail={m.detail}
                  />
                ))}
              </div>
            ),
          }
        : { state: "empty", missing: "No data blocks to list yet." };
    }
    if (block.type === "toc") {
      item.resolved = headings.length
        ? {
            state: "ready",
            title: block.title || "Contents",
            body: (
              <ol className="toc">
                {headings.map((h, i) => (
                  <li key={h}>
                    <span>{i + 1}</span>
                    {h}
                  </li>
                ))}
              </ol>
            ),
          }
        : {
            state: "empty",
            missing: "Add section headings to list them here.",
          };
    }
    if (block.type === "cover") {
      const range = coverRange(dates);
      item.resolved = {
        state: "ready",
        bare: true,
        body: (
          <div className="cover">
            <p className="cap">{block.text || "Prepared for"}</p>
            <dl>
              <dt>Prepared for</dt>
              <dd>{ctx.brandName}</dd>
              {ctx.project.domain ? (
                <>
                  <dt>Website</dt>
                  <dd>{ctx.project.domain}</dd>
                </>
              ) : null}
              {range ? (
                <>
                  <dt>Covers</dt>
                  <dd>{range}</dd>
                </>
              ) : null}
            </dl>
          </div>
        ),
      };
    }
    if (block.type === "branding") {
      item.resolved = {
        state: "ready",
        bare: true,
        body: <BrandCard name={ctx.brandName} />,
      };
    }
  }
  return resolved;
}

/** The client's brand card: no logo is stored, so their initials stand in. */
function BrandCard({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return (
    <div className="brand">
      <span className="ini">{initials}</span>
      <span>
        <b>{name}</b>
        <small>
          Prepared by {PRODUCT_WORDMARK}, by {COMPANY_NAME}
        </small>
      </span>
    </div>
  );
}

function MethodRow({ label, detail }: { label: string; detail: string }) {
  return (
    <>
      <b>{label}</b>
      <span>{detail}</span>
    </>
  );
}

function dedupe<T extends { label: string; detail: string }>(list: T[]) {
  const seen = new Set<string>();
  return list.filter((item) => {
    const key = `${item.label}|${item.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The words of every shown block, for SAM and the number check. */
export function reportFacts(list: ResolvedBlock[]): string[] {
  const seen = new Set<string>();
  return flat(list)
    .filter(shown)
    .flatMap((item) => item.resolved.facts ?? [])
    .filter((fact) => {
      if (seen.has(fact)) return false;
      seen.add(fact);
      return true;
    });
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function BlockView({
  item,
  appendixLetter,
  sectionNumber,
}: {
  item: ResolvedBlock;
  appendixLetter?: string;
  sectionNumber?: number;
}): ReactNode {
  const { block, resolved } = item;
  // Only the editor preview draws these; a made report leaves them out.
  if (HIDDEN.has(resolved.state)) {
    return (
      <section className="blk" data-block={block.id} data-type={block.type}>
        <div className="bh">
          <h3>{block.title || REPORT_BLOCKS[block.type].label}</h3>
          <span className="cap">Left out until it has data</span>
        </div>
        <p className="ph">{resolved.missing ?? "No data yet."}</p>
      </section>
    );
  }
  if (block.type === "columns" || block.type === "grid") {
    const kids = item.children.filter(shown);
    if (kids.length === 0) return null;
    const split = block.options?.columns ?? "2";
    const cls =
      block.type === "grid"
        ? "grd"
        : `cols ${{ "2": "c2", "2:1": "c21", "1:2": "c12", "3": "c3" }[split]}`;
    return (
      <div className="blk" data-block={block.id}>
        {block.title ? (
          <div className="bh">
            <h3>{block.title}</h3>
          </div>
        ) : null}
        <div className={cls}>
          {kids.map((kid) => (
            <BlockView key={kid.block.id} item={kid} />
          ))}
        </div>
      </div>
    );
  }
  const title = block.title || resolved.title;
  const caption = block.subtitle || resolved.caption;
  const stale = resolved.state === "stale";
  const isHeading = block.type === "heading" || block.type === "subheading";
  const classes = ["blk", resolved.splits ? "sp" : "", isHeading ? "sec" : ""]
    .filter(Boolean)
    .join(" ");
  const head =
    !resolved.bare && (title || caption || resolved.date) ? (
      <div className="bh">
        <h3>{title}</h3>
        <span className="cap">
          {stale && resolved.date ? (
            <span className="old">
              <i className="dot" style={{ background: "#d99100" }} />
              Data from {fullDay(resolved.date)}
            </span>
          ) : (
            [caption, resolved.date && !caption ? fullDay(resolved.date) : null]
              .filter(Boolean)
              .join(" · ")
          )}
        </span>
      </div>
    ) : null;
  return (
    <section className={classes} data-block={block.id} data-type={block.type}>
      {isHeading && sectionNumber ? (
        <span className="no">{String(sectionNumber).padStart(2, "0")}</span>
      ) : null}
      {head}
      {resolved.note ? (
        <p className="fail">
          <i className="dot" style={{ background: "#d99100" }} />
          {resolved.note}
        </p>
      ) : null}
      {resolved.body}
      {resolved.partial ? (
        <p className="cut">
          {resolved.partial}
          {appendixLetter ? ` Full list in Appendix ${appendixLetter}.` : ""}
        </p>
      ) : null}
    </section>
  );
}

export function renderReportHtml(input: {
  title: string;
  /** The kind of report, for the header: "Rankings". */
  kind: string;
  ctx: ReportContext;
  blocks: ResolvedBlock[];
  /** The editor outlines this block. */
  selected?: string;
  /** "client" puts the client's brand card under the title. */
  branding?: "waypoint" | "client";
}): string {
  const { ctx } = input;
  const visible = ctx.preview ? input.blocks : input.blocks.filter(shown);
  const appendices = flat(visible).filter((item) => item.resolved.appendix);
  const letters = new Map(
    appendices.map((item, i) => [item.block.id, LETTERS[i] ?? String(i + 1)]),
  );
  const all = flat(visible);
  const tools = [
    ...new Set(
      all.flatMap((item) => {
        const source = REPORT_BLOCKS[item.block.type];
        return item.resolved.method && "source" in source && source.source
          ? [item.resolved.method.label]
          : item.resolved.method
            ? [item.resolved.method.label]
            : [];
      }),
    ),
  ];
  const bySam = all.some((item) => ctx.texts.get(item.block.id));
  const dates = all.flatMap((item) =>
    item.resolved.date ? [item.resolved.date] : [],
  );
  const range = coverRange(dates);
  const subtitle = [
    ctx.brandName,
    range
      ? dates.length > 1 && range.includes(" to ")
        ? `data from ${range}`
        : `data of ${range}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  let section = 0;
  const footerRight = [
    tools.length ? `Numbers from ${tools.slice(0, 3).join(", ")}.` : "",
    bySam ? "Words by SAM." : "",
  ]
    .filter(Boolean)
    .join(" ");
  const footerLeft = `Prepared for ${ctx.brandName} · ${SECONDARY_DOMAIN}`;
  const headerRight = `${input.kind}${ctx.project.domain ? ` · ${ctx.project.domain}` : ""}`;

  const body = renderToStaticMarkup(
    <div className="wr">
      <div className="page">
        <header className="hd" data-block="header">
          <div className="lk">
            <img src={LOGO_PATH} alt={LOGO_ALT} />
            <span>
              <b>{PRODUCT_WORDMARK}</b>
              <small>by {COMPANY_NAME}</small>
            </span>
          </div>
          <span>
            {headerRight}
            <br />
            {longDay(ctx.now)}
          </span>
        </header>
        <div className="ttl" data-block="title">
          <h1>{input.title}</h1>
          {subtitle ? <p className="cap">{subtitle}</p> : null}
        </div>
        {input.branding === "client" &&
        !all.some((item) => item.block.type === "branding") ? (
          <section className="blk" data-block="client-brand">
            <BrandCard name={ctx.brandName} />
          </section>
        ) : null}
        {visible.map((item) => (
          <BlockView
            key={item.block.id}
            item={item}
            appendixLetter={letters.get(item.block.id)}
            sectionNumber={
              item.block.type === "subheading" ? ++section : undefined
            }
          />
        ))}
        {appendices.length ? (
          <div className="apx" data-block="appendix">
            {appendices.map((item) => {
              const apx = item.resolved.appendix;
              if (!apx) return null;
              return (
                <section className="blk sp" key={item.block.id}>
                  <div className="bh">
                    <h3>
                      Appendix {letters.get(item.block.id)}: {apx.title}
                    </h3>
                    <span className="cap">{apx.caption}</span>
                  </div>
                  {apx.body}
                </section>
              );
            })}
          </div>
        ) : null}
        <footer className="ft" data-block="footer">
          <span>{footerLeft}</span>
          <span>{footerRight}</span>
        </footer>
      </div>
    </div>,
  );

  const numbered = body;
  const withSelection = input.selected
    ? numbered.replace(
        `data-block="${input.selected}"`,
        `data-block="${input.selected}" data-selected="true"`,
      )
    : numbered;

  const printCss = `@page{@top-left{content:${cssString(`${PRODUCT_WORDMARK} by ${COMPANY_NAME}`)};font:11px Onest,system-ui,sans-serif;color:#666}@top-right{content:${cssString(`${input.title} · ${fullDay(ctx.now)}`)};font:11px Onest,system-ui,sans-serif;color:#666}@bottom-left{content:${cssString(footerLeft)};font:11px Onest,system-ui,sans-serif;color:#666}@bottom-right{content:${cssString(`${footerRight ? `${footerRight} · ` : ""}Page `)} counter(page) " of " counter(pages);font:11px Onest,system-ui,sans-serif;color:#666}}@page:first{@top-left{content:none}@top-right{content:none}}@media print{.wr .ft{display:none}}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${escapeText(input.title)}</title><style>${REPORT_CSS}${printCss}</style></head><body>${withSelection}</body></html>`;
}

const escapeText = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const cssString = (value: string) =>
  `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("<", "\\3c ").replaceAll("\n", " ")}"`;
