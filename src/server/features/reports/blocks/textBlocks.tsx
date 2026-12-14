import { sortBy } from "remeda";
import { fullDay } from "@/server/features/reports/blocks/format";
import { Legend, STATUS_LEGEND } from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import { SECONDARY_DOMAIN } from "@/shared/branding";
import { REPORT_BLOCKS, type ReportBlock } from "@/shared/report-blocks";

/*
 * Text, shared and layout blocks that need no stored data. Words SAM writes
 * arrive in ctx.texts by block id; typed words are the template's own. A SAM
 * block with no words yet is left out of a report, and in the editor preview
 * shows what SAM will be asked to write.
 */

export const SAM_LINE = "Written by SAM from the numbers in this report.";

function samWords(block: ReportBlock, ctx: ReportContext) {
  return ctx.texts.get(block.id)?.text?.trim() || block.text?.trim() || "";
}

function placeholder(block: ReportBlock): Resolved {
  return {
    state: "ready",
    bare: true,
    body: (
      <p className="ph">
        SAM writes this when the report is made
        {block.prompt ? `: ${block.prompt}` : "."}
      </p>
    ),
  };
}

const paragraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part, i) => (
      <p className="para" key={i}>
        {part}
      </p>
    ));

/** Text by SAM, Paragraph, Key takeaway. */
export async function samText(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const text = samWords(block, ctx);
  if (!text)
    return ctx.preview
      ? placeholder(block)
      : empty("SAM hasn't written this yet.");
  const bySam = Boolean(ctx.texts.get(block.id)?.text);
  if (block.type === "takeaway") {
    return {
      state: "ready",
      bare: !block.title,
      body: (
        <div className="take">
          <p>{text}</p>
          {bySam ? <span className="cap">{SAM_LINE}</span> : null}
        </div>
      ),
    };
  }
  return {
    state: "ready",
    bare: !block.title,
    body: (
      <div className="prose">
        {paragraphs(text)}
        {bySam && block.type === "sam_text" ? (
          <p className="cap">{SAM_LINE}</p>
        ) : null}
      </div>
    ),
  };
}

export async function note(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const text = samWords(block, ctx);
  if (!text) return ctx.preview ? placeholder(block) : empty("Type the note.");
  return {
    state: "ready",
    bare: true,
    body: (
      <div className="note">
        <b>{block.title || "Note"}</b>
        <p>{text}</p>
      </div>
    ),
  };
}

export async function notes(block: ReportBlock): Promise<Resolved> {
  const text = block.text?.trim();
  if (!text) return empty("Type the notes.");
  return {
    state: "ready",
    bare: !block.title,
    body: <div className="prose">{paragraphs(text)}</div>,
  };
}

export async function list(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const items = ctx.texts.get(block.id)?.items ?? block.items ?? [];
  if (items.length === 0)
    return ctx.preview
      ? placeholder(block)
      : empty("SAM hasn't written this list yet.");
  const Tag = block.options?.style === "numbers" ? "ol" : "ul";
  return {
    state: "ready",
    bare: !block.title,
    splits: true,
    body: (
      <Tag className="lst">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </Tag>
    ),
  };
}

export async function heading(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const title = block.title?.trim();
  if (!title) return empty("Type the heading.");
  const subtitle =
    ctx.texts.get(block.id)?.text?.trim() || block.subtitle?.trim();
  return {
    state: "ready",
    bare: true,
    body: (
      <div className="shd">
        <h2>{title}</h2>
        {subtitle ? <p className="cap">{subtitle}</p> : null}
      </div>
    ),
  };
}

export async function quote(block: ReportBlock): Promise<Resolved> {
  const text = block.text?.trim();
  if (!text)
    return empty(
      "Type a quote, or pick a Google review once reviews are saved.",
    );
  return {
    state: "ready",
    bare: true,
    body: (
      <blockquote className="qt">
        <p>{text}</p>
        {block.author ? <footer>{block.author}</footer> : null}
      </blockquote>
    ),
  };
}

export async function signOff(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  return {
    state: "ready",
    bare: true,
    body: (
      <div className="sign">
        <p>
          {block.text?.trim() ||
            "Questions about this report? Reply to this email."}
          <br />
          {block.name ? (
            <>
              <b>{block.name}</b>, {ctx.brandName}
            </>
          ) : (
            <b>{ctx.brandName}</b>
          )}
        </p>
        <span className="c">{ctx.project.domain ?? SECONDARY_DOMAIN}</span>
      </div>
    ),
  };
}

export async function layout(block: ReportBlock): Promise<Resolved> {
  if (block.type === "page_break") {
    return {
      state: "ready",
      bare: true,
      body: (
        <div className="pbk" aria-hidden="true">
          <span>New page</span>
        </div>
      ),
    };
  }
  if (block.type === "spacer") {
    const size = { s: 16, m: 32, l: 48 }[block.options?.size ?? "m"];
    return {
      state: "ready",
      bare: true,
      body: <div style={{ height: size }} aria-hidden="true" />,
    };
  }
  if (block.type === "divider") {
    return {
      state: "ready",
      bare: true,
      body: (
        <hr className={block.options?.weight === "section" ? "dv2" : "dv1"} />
      ),
    };
  }
  if (block.type === "legend") {
    return {
      state: "ready",
      bare: true,
      body: <Legend items={STATUS_LEGEND} dots />,
    };
  }
  if (block.type === "appendix") {
    return { state: "ready", bare: true, body: null };
  }
  if (block.type === "image") {
    return empty(
      "Screenshots come from a saved page capture; none is saved yet.",
    );
  }
  return empty(`${REPORT_BLOCKS[block.type].label} has nothing to show.`);
}

export async function glossary(block: ReportBlock): Promise<Resolved> {
  const terms = block.terms ?? [];
  if (terms.length === 0) return empty("Type the terms and what they mean.");
  return {
    state: "ready",
    title: block.title || "Glossary",
    body: (
      <dl className="glo">
        {terms.map((term) => (
          <div key={term.term} data-term={term.term.toLowerCase()}>
            <dt>{term.term}</dt>
            <dd>{term.definition}</dd>
          </div>
        ))}
      </dl>
    ),
  };
}

export const coverRange = (dates: string[]) => {
  const sorted = sortBy(dates, (date) => date);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) return null;
  return first.slice(0, 10) === last.slice(0, 10)
    ? fullDay(last)
    : `${fullDay(first).replace(/, \d{4}$/, first.slice(0, 4) === last.slice(0, 4) ? "" : "$&")} to ${fullDay(last)}`;
};
