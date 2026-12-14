import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  COMPANY_NAME,
  LOGO_ALT,
  LOGO_PATH,
  PRODUCT_WORDMARK,
} from "@/shared/branding";

/*
 * US Letter documents the app prints to PDF: the Site audit report and the
 * Action plan. A sheet is 816 × 1056 CSS pixels, one Letter page at 96 dpi.
 * "Download PDF" opens the browser's print dialog with only the document in
 * it; the person saves it as a PDF there. Sheet styles are scoped to .wp-doc
 * and are the same on screen and on paper.
 */
export const PRINT_DOCUMENT_CSS = `
.wp-print-root{display:none}
@media print{
  @page{size:letter;margin:0}
  html,body{background:#fff!important;height:auto!important;overflow:visible!important}
  body>*:not(.wp-print-root){display:none!important}
  .wp-print-root{display:block!important}
  .wp-print-root .wp-sheet{margin:0!important;box-shadow:none!important;break-after:page}
}
.wp-doc{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.wp-sheet{width:816px;min-height:1056px;box-sizing:border-box;padding:40px 48px 36px;background:#fff;color:#191919;font:14px/1.4 Onest,system-ui,sans-serif;display:flex;flex-direction:column;gap:22px;margin:0 auto 24px;box-shadow:0 1px 3px rgba(0,0,0,.35)}
.wp-sheet *{box-sizing:border-box}.wp-sheet p{margin:0}.wp-sheet h1,.wp-sheet h2,.wp-sheet h3{margin:0}
.wp-doc .hd{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:14px;border-bottom:1px solid #191919}
.wp-doc .lk{display:flex;align-items:center;gap:4px}.wp-doc .lk img{display:block;width:34px;height:34px}
.wp-doc .lk b{display:block;font-size:19px;font-weight:600;letter-spacing:-.035em;line-height:1}.wp-doc .lk small{display:block;margin-top:3px;font-size:11px;color:#666;letter-spacing:.02em}
.wp-doc .hd>span{font-size:12px;color:#666;text-align:right}
.wp-doc h1{font-size:24px;line-height:1.15;font-weight:600;letter-spacing:-.02em}
.wp-doc h2{font-size:15px;font-weight:600;letter-spacing:-.005em}
.wp-doc .cap{font-size:12px;color:#666}
.wp-doc .sec{display:flex;flex-direction:column;gap:10px}
.wp-doc .sh{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.wp-doc .kp{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.wp-doc .kp.k4{grid-template-columns:repeat(4,1fr)}
.wp-doc .tile{padding:12px 14px;border:1px solid #e2e4e8;border-radius:10px;display:flex;flex-direction:column;gap:2px}
.wp-doc .tile .l{font-size:12px;color:#666}.wp-doc .tile .v{font-size:28px;line-height:1.1;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.wp-doc .tile .v small{font-size:14px;font-weight:500;color:#666;letter-spacing:0}.wp-doc .tile .s{font-size:12px;color:#444;display:flex;align-items:center;flex-wrap:wrap;gap:2px 10px}.wp-doc .tile .s em{font-style:normal;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}.wp-doc .tile .s .pr{display:flex;flex-wrap:nowrap;align-items:center;gap:10px}
.wp-doc .dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:none}
.wp-doc .sw{display:inline-block;width:10px;height:10px;border-radius:2px;flex:none}
.wp-doc .lg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:#444}.wp-doc .lg span{display:inline-flex;align-items:center;gap:5px}
.wp-doc .bars{display:grid;grid-template-columns:var(--lw,220px) minmax(0,1fr) 44px;column-gap:10px;row-gap:5px;align-items:center;font-size:12.5px}
.wp-doc .bars .n{color:#191919;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wp-doc .trk{position:relative;height:14px;display:block}.wp-doc .trk i{position:absolute;left:0;top:0;bottom:0;border-radius:0 4px 4px 0}
.wp-doc .bars .v{text-align:right;font-variant-numeric:tabular-nums;font-weight:500}
.wp-doc .gh{grid-column:1/-1;font-size:11.5px;color:#666;padding-top:6px;border-bottom:1px solid #e7e7e7;padding-bottom:3px}
.wp-doc .stk{display:flex;gap:2px;height:22px}.wp-doc .stk i{display:block;height:100%}.wp-doc .stk i:first-child{border-radius:4px 0 0 4px}.wp-doc .stk i:last-child{border-radius:0 4px 4px 0}
.wp-doc .tb{width:100%;border-collapse:separate;border-spacing:0;font-size:11.5px;line-height:1.25}
.wp-doc .tb th{padding:0 5px 6px 0;border-bottom:1px solid #9a9a9a;text-align:left;font-weight:500;color:#555;vertical-align:bottom}
.wp-doc .tb td,.wp-doc .tb tbody th{padding:3px 5px 3px 0;border-bottom:1px solid #ececec;text-align:left;vertical-align:top;font-weight:400;font-variant-numeric:tabular-nums}
.wp-doc .tb tbody th{font-weight:500;overflow-wrap:anywhere;color:#191919}.wp-doc .tb .r{text-align:right}
.wp-doc .tb tr{break-inside:avoid}
.wp-doc .bad{color:#b42324}.wp-doc .wrn{color:#8a5300}.wp-doc .mut{color:#777}.wp-doc .gd{color:#006c10}
.wp-doc .ft{margin-top:auto;display:flex;justify-content:space-between;font-size:11px;color:#666;padding-top:10px;border-top:1px solid #e7e7e7}
`;

/** The document's page styles, once per page that shows a document. */
export function PrintDocumentStyles() {
  return <style>{PRINT_DOCUMENT_CSS}</style>;
}

/** One Letter page of a document. */
export function Sheet({ children }: { children: ReactNode }) {
  return <section className="wp-sheet">{children}</section>;
}

/** The logo, wordmark and company name, at the top left of every sheet. */
export function SheetBrand() {
  return (
    <div className="lk">
      <img src={LOGO_PATH} alt={LOGO_ALT} />
      <span>
        <b>{PRODUCT_WORDMARK}</b>
        <small>by {COMPANY_NAME}</small>
      </span>
    </div>
  );
}

/** One row of a `.bars` chart: name, bar scaled to `max`, value. */
export function Bar({
  name,
  value,
  max,
  color,
  label,
}: {
  name: ReactNode;
  value: number;
  max: number;
  color: string;
  label?: ReactNode;
}) {
  const width = max === 0 ? 0 : Math.max((value / max) * 100, value ? 0.8 : 0);
  return (
    <>
      <span className="n">{name}</span>
      <span className="trk">
        <i style={{ width: `${width.toFixed(1)}%`, background: color }} />
      </span>
      <span className="v">{label ?? value.toLocaleString("en-US")}</span>
    </>
  );
}

/** Labeled facts in a grid, for a document's "About this" section. */
export function Facts({
  items,
  columns,
}: {
  items: [string, ReactNode][];
  columns: number;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
        gap: "10px 14px",
        fontSize: 12.5,
      }}
    >
      {items.map(([label, value]) => (
        <span key={label} style={{ overflowWrap: "anywhere" }}>
          <span className="cap" style={{ display: "block" }}>
            {label}
          </span>
          {value}
        </span>
      ))}
    </div>
  );
}

/**
 * Prints `document` on its own: Download PDF calls `print`. The document is
 * mounted only while printing, at the top of the page body, so the app
 * around it is left off the paper.
 */
export function usePrintDocument(document: () => ReactNode) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    // After the document has rendered into the page.
    const frame = window.requestAnimationFrame(() => window.print());
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);
  return {
    print: () => setPrinting(true),
    printing,
    portal: printing
      ? createPortal(
          <div className="wp-print-root">
            <PrintDocumentStyles />
            <div className="wp-doc">{document()}</div>
          </div>,
          window.document.body,
        )
      : null,
  };
}
