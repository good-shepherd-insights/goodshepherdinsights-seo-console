/*
 * Report styles. Spacing comes from one token set (8px grid): 48px page
 * margins, 32px between blocks, 48px before a section heading, 16px panel
 * padding, 8px from a label to its value, 24px gutters, 36px table rows with 12px cell
 * padding, line-height 1.5, text at most 70 characters wide.
 *
 * Screen: one Letter-wide column (816px, 720px of content). Print: US Letter
 * with the header and page numbers in the page margins; blocks never split
 * except tables and lists, and a heading stays with the block under it.
 */
export const REPORT_CSS = `
.wr{--u:8px;--page-x:48px;--page-y:48px;--gap:32px;--gap-sec:48px;--pad:16px;--lv:8px;--gut:24px;--row:36px;--cell:12px;--lh:1.5;--measure:70ch;
--ink:#191919;--ink2:#444;--mut:#666;--line:#e2e4e8;--hair:#ececec;--rule:#9a9a9a;--panel:#f5f6f8;--accent:#191919;
--you:#257de0;--good:#1f8a4c;--room:#d99100;--fix:#c8432f;
font:14px/var(--lh) Onest,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.wr *{box-sizing:border-box}
.wr p,.wr h1,.wr h2,.wr h3,.wr h4,.wr ul,.wr ol,.wr dl,.wr dd,.wr blockquote,.wr figure{margin:0}
.wr .page{width:816px;max-width:100%;margin:0 auto;background:#fff;padding:var(--page-y) var(--page-x);display:flex;flex-direction:column;gap:var(--gap)}
.wr .hd{display:flex;align-items:center;justify-content:space-between;gap:var(--pad);padding-bottom:var(--pad);border-bottom:1px solid var(--ink)}
.wr .lk{display:flex;align-items:center;gap:4px}.wr .lk img{display:block;width:34px;height:34px}
.wr .lk b{display:block;font-size:19px;font-weight:600;letter-spacing:-.035em;line-height:1}.wr .lk small{display:block;margin-top:3px;font-size:11px;color:var(--mut);letter-spacing:.02em}
.wr .hd>span{font-size:12px;color:var(--mut);text-align:right;line-height:var(--lh)}
.wr .ttl{display:flex;flex-direction:column;gap:var(--lv)}
.wr .ttl h1{font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-.02em}
.wr .cap{font-size:12px;color:var(--mut);line-height:var(--lh)}
.wr .ttl .cap{font-size:13px}
.wr .blk{display:flex;flex-direction:column;gap:var(--pad);break-inside:avoid}
.wr .blk.sp{break-inside:auto}
.wr .blk.sec{margin-top:calc(var(--gap-sec) - var(--gap))}
.wr .bh{display:flex;justify-content:space-between;align-items:baseline;gap:var(--pad);break-after:avoid}
.wr .bh h3{font-size:16px;font-weight:600;line-height:1.3;letter-spacing:-.005em}
.wr .bh .cap{text-align:right}
.wr .bh .old{display:inline-flex;align-items:center;gap:6px;color:#7a5200}
.wr .bn{font-size:12.5px;color:var(--ink2)}
.wr .dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:none}
.wr .sw{display:inline-block;width:10px;height:10px;border-radius:2px;flex:none}
.wr .lg{display:flex;flex-wrap:wrap;gap:var(--u) var(--pad);font-size:12px;color:var(--ink2)}.wr .lg span{display:inline-flex;align-items:center;gap:6px}
.wr .kp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:1fr;gap:var(--pad)}.wr .kp.k3{grid-template-columns:repeat(3,1fr)}.wr .kp.k2{grid-template-columns:repeat(2,1fr)}
.wr .tile{padding:var(--pad);border:1px solid var(--line);border-radius:8px;display:flex;flex-direction:column;gap:var(--lv);min-height:112px;break-inside:avoid}
.wr .tile .l{font-size:12px;color:var(--mut);display:flex;align-items:center;gap:6px;line-height:1.3}
.wr .tile .v{font-size:26px;line-height:1.1;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.wr .tile .v small{font-size:13px;font-weight:500;color:var(--mut);letter-spacing:0}
.wr .tile .s{font-size:12px;color:var(--ink2);line-height:1.4}
.wr .up{color:#006c10}.wr .dn{color:#b42324}.wr .mut{color:#777}
.wr .para{font-size:14px;line-height:var(--lh);max-width:var(--measure);color:#222}
.wr .prose{display:flex;flex-direction:column;gap:var(--u)}
.wr .ph{font-size:13px;color:var(--mut);padding:var(--pad);border:1px dashed #b8bcc4;border-radius:8px;max-width:none}
.wr .take{padding:var(--pad) 0;border-top:2px solid var(--ink);border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:var(--lv)}
.wr .take p{font-size:18px;font-weight:600;line-height:1.4;letter-spacing:-.01em;max-width:var(--measure)}
.wr .note{display:grid;grid-template-columns:auto minmax(0,1fr);gap:var(--pad);padding:var(--pad);background:var(--panel);border-radius:8px;font-size:13.5px;line-height:var(--lh)}.wr .note b{font-size:12px;font-weight:600;line-height:1.7}
.wr .note p{max-width:var(--measure)}
.wr .exec{display:grid;grid-template-columns:minmax(0,1fr) 200px;gap:var(--gut);align-items:start}
.wr .exec ul{list-style:none;padding:0 0 0 var(--gut);border-left:1px solid var(--line);display:flex;flex-direction:column;gap:var(--pad)}
.wr .exec li{font-size:13px;line-height:1.4;color:var(--ink2)}.wr .exec li b{display:block;font-size:20px;font-weight:600;letter-spacing:-.02em;color:var(--ink);margin-bottom:2px}
.wr .lst{padding-left:var(--gut);display:flex;flex-direction:column;gap:var(--u);max-width:var(--measure)}
.wr .shd{display:flex;flex-direction:column;gap:var(--lv);padding-bottom:var(--u);border-bottom:2px solid var(--ink)}
.wr .shd h2{font-size:22px;font-weight:600;letter-spacing:-.015em;line-height:1.25}
.wr .blk.sec>.no{font-size:12px;font-weight:600;color:var(--accent);letter-spacing:.06em}
.wr .qt{padding:var(--pad);border-left:3px solid var(--rule);display:flex;flex-direction:column;gap:var(--lv)}
.wr .qt p{font-size:15px;line-height:var(--lh);max-width:var(--measure)}.wr .qt footer{font-size:12px;color:var(--mut)}
.wr .sign{display:grid;grid-template-columns:1fr auto;gap:var(--pad);align-items:end;padding-top:var(--pad);border-top:1px solid var(--ink)}
.wr .sign p{font-size:13.5px;line-height:var(--lh)}.wr .sign .c{font-size:12.5px;color:var(--ink2);text-align:right;line-height:var(--lh)}
.wr .pbk{display:flex;align-items:center;gap:var(--u);color:var(--mut);font-size:11px}.wr .pbk::before,.wr .pbk::after{content:"";flex:1;border-top:1px dashed #c9ccd2}
.wr .dv1{border:0;border-top:1px solid var(--line);margin:0}.wr .dv2{border:0;border-top:2px solid var(--ink);margin:0}
.wr .glo{display:grid;grid-template-columns:160px 1fr;gap:var(--u) var(--gut);font-size:13px;line-height:var(--lh)}.wr .glo div{display:contents}.wr .glo dt{font-weight:600}.wr .glo dd{color:var(--ink2);max-width:var(--measure)}
.wr .meth{display:grid;grid-template-columns:160px minmax(0,1fr);gap:var(--u) var(--gut);font-size:12.5px;line-height:var(--lh)}.wr .meth b{font-weight:500;color:#555}
.wr .toc{list-style:none;padding:0;display:flex;flex-direction:column;font-size:13.5px}.wr .toc li{display:grid;grid-template-columns:24px 1fr;gap:var(--u);align-items:center;height:var(--row);border-bottom:1px solid var(--hair)}.wr .toc li span{color:var(--accent);font-weight:600}
.wr .cover{min-height:336px;display:flex;flex-direction:column;justify-content:space-between;gap:var(--gap);padding:var(--gap);border:1px solid var(--line);border-top:4px solid var(--accent);border-radius:8px}
.wr .cover h1,.wr .cover h2{font-size:30px;line-height:1.15;font-weight:600;letter-spacing:-.025em}
.wr .cover dl{display:grid;grid-template-columns:140px 1fr;gap:var(--u) var(--gut);font-size:14px}.wr .cover dt{color:var(--mut)}
.wr .brand{display:flex;align-items:center;gap:12px}.wr .brand .ini{width:44px;height:44px;border-radius:8px;background:var(--accent);color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center;font-size:16px}
.wr .brand b{display:block;font-size:16px}.wr .brand small{font-size:12px;color:var(--mut)}
.wr .tb{width:100%;border-collapse:collapse;font-size:12.5px;line-height:1.3}
.wr .tb th,.wr .tb td{height:var(--row);padding:var(--u) var(--cell);text-align:left}.wr .tb thead th{border-bottom:1px solid var(--rule);font-weight:500;color:#555;vertical-align:bottom}
.wr .tb td,.wr .tb tbody th{border-bottom:1px solid var(--hair);vertical-align:middle;font-weight:400;font-variant-numeric:tabular-nums}
.wr .tb tbody th{font-weight:500;color:var(--ink);overflow-wrap:anywhere}
.wr .tb .r{text-align:right}.wr .tb th:first-child,.wr .tb td:first-child{padding-left:0}.wr .tb th:last-child,.wr .tb td:last-child{padding-right:0}
.wr .tb .c{text-align:center}.wr .tb tr.me th,.wr .tb tr.me td{background:#fff6dd}
.wr .tb thead{display:table-header-group}.wr .tb tr{break-inside:avoid}
.wr .hm .cell{display:inline-flex;min-width:36px;height:24px;align-items:center;justify-content:center;border-radius:4px;font-style:normal;font-size:12px;font-weight:600}
.wr .ch{display:block;max-width:100%;height:auto}
.wr .bars{display:grid;grid-template-columns:var(--lw,200px) minmax(0,1fr) 56px;gap:var(--u) var(--pad);align-items:center;font-size:12.5px}
.wr .bars .br{display:contents}
.wr .bars .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wr .trk{position:relative;height:16px;display:block;background:#f1f3f5;border-radius:0 4px 4px 0}.wr .trk i{position:absolute;left:0;top:0;bottom:0;border-radius:0 4px 4px 0;background:#84b9f3}
.wr .bars .v{text-align:right;font-variant-numeric:tabular-nums;font-weight:500}
.wr .srow{display:flex;align-items:center;gap:var(--pad);font-size:12.5px}.wr .srow b{width:80px;font-weight:500;flex:none}
.wr .stk{display:flex;gap:2px;height:24px;flex:1}.wr .stk i{display:flex;align-items:center;justify-content:center;height:100%;font-style:normal;font-size:11px;font-weight:600;color:#fff}
.wr .stk i:first-child{border-radius:4px 0 0 4px}.wr .stk i:last-child{border-radius:0 4px 4px 0}
.wr .dn2{display:flex;align-items:center;gap:var(--gut)}.wr .dn2 ul{list-style:none;padding:0;display:flex;flex-direction:column;gap:var(--u);font-size:13px}.wr .dn2 li{display:flex;align-items:center;gap:var(--u)}
.wr .spk{vertical-align:middle}
.wr .fun{display:flex;flex-direction:column;gap:var(--u)}.wr .fs{display:grid;grid-template-columns:160px minmax(0,1fr) 120px;gap:var(--pad);align-items:center;font-size:12.5px}.wr .fs .trk{height:24px}.wr .fs .trk i{background:var(--you)}.wr .fs .v{font-weight:600;text-align:right}.wr .fs .v small{font-weight:400;color:var(--mut)}
.wr .rec{display:grid;align-items:start;grid-template-columns:112px minmax(0,1fr);gap:var(--u) var(--gut);padding:var(--pad) 0;border-bottom:1px solid var(--line);font-size:13.5px;line-height:var(--lh);break-inside:avoid}
.wr .rec h4{font-size:14.5px;font-weight:600}.wr .rec p{max-width:var(--measure)}.wr .rec .m{grid-column:2;font-size:12.5px;color:#555}
.wr .rec .p{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600}
.wr .steps{list-style:none;padding:0;display:flex;flex-direction:column}
.wr .steps li{display:grid;grid-template-columns:40px minmax(0,1fr);padding:var(--pad) 0;border-bottom:1px solid var(--line);break-inside:avoid}
.wr .steps h4{font-size:14px;font-weight:600}.wr .steps p{font-size:13px;color:var(--ink2);max-width:var(--measure)}.wr .steps .m{font-size:12px;color:var(--mut)}
.wr .steps .done h4{text-decoration:line-through;color:var(--mut)}
.wr .num{display:inline-flex;width:24px;height:24px;border-radius:50%;background:#ffb612;color:var(--ink);font-size:12px;font-weight:600;align-items:center;justify-content:center}
.wr .prog{display:flex;flex-direction:column;gap:var(--u);font-size:13px}.wr .prog b{font-size:22px}.wr .prog .trk{height:8px}.wr .prog .trk i{background:var(--good)}
.wr .stand{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--gut)}
.wr .st2{display:flex;flex-direction:column;gap:var(--lv);padding:var(--pad);border:1px solid var(--line);border-radius:8px;font-size:13px}
.wr .st2 .l{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--mut)}.wr .st2 .m{font-size:11.5px;color:var(--mut)}
.wr .cols{display:grid;gap:var(--gut);align-items:start}
.wr .cols.c2{grid-template-columns:repeat(2,minmax(0,1fr))}.wr .cols.c21{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}.wr .cols.c12{grid-template-columns:minmax(0,1fr) minmax(0,2fr)}.wr .cols.c3{grid-template-columns:repeat(3,minmax(0,1fr))}
.wr .cols>.blk{min-width:0}
.wr .cols .kp{grid-template-columns:repeat(2,minmax(0,1fr))}
.wr .grd{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--gut)}
.wr .cut{font-size:12px;color:var(--mut)}
.wr .fail{font-size:12.5px;color:#7a5200;display:flex;align-items:center;gap:6px}
.wr .card{display:grid;grid-template-columns:1fr auto;gap:var(--pad);padding:var(--pad);border:1px solid var(--line);border-radius:8px;font-size:13px}
.wr .card h4{font-size:16px;font-weight:600}.wr .card .m{color:var(--mut);font-size:12.5px}
.wr .lst2{list-style:none;padding:0;font-size:13px}.wr .lst2 li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--pad);min-height:var(--row);padding:var(--u) 0;border-bottom:1px solid var(--hair);break-inside:avoid}.wr .lst2 li span{color:var(--mut);font-size:12px}
.wr .rv{display:flex;flex-direction:column;gap:var(--u);padding:var(--pad) 0;border-bottom:1px solid var(--hair);font-size:13px;break-inside:avoid}.wr .rv .m{font-size:12px;color:var(--mut)}.wr .rv .o{font-size:12px;color:var(--ink2);padding-left:var(--cell);border-left:1px solid #c9ccd2}
.wr .ans{font-size:13px;line-height:var(--lh);padding:var(--pad);background:var(--panel);border-radius:8px;max-width:none}.wr .ans mark{background:#fff0c2;padding:0 2px}
.wr .chk2{display:grid;grid-template-columns:16px minmax(0,1fr) auto;gap:var(--u);align-items:center;min-height:var(--row);border-bottom:1px solid var(--hair);font-size:12.5px}
.wr .ok{color:var(--good);font-weight:700}.wr .bad{color:var(--fix);font-weight:700}.wr .wrn{color:#b07400;font-weight:700}
.wr .grid-map{display:grid;gap:3px;max-width:320px}.wr .grid-map i{aspect-ratio:1;border-radius:50%;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:10px;font-weight:600;color:#fff}
.wr .grid-map i.me{outline:2px solid var(--ink);outline-offset:1px}
.wr .apx{display:flex;flex-direction:column;gap:var(--gap)}
.wr .apx-h{font-size:20px;font-weight:600;padding-bottom:var(--u);border-bottom:2px solid var(--ink)}
.wr .ft{display:flex;justify-content:space-between;gap:var(--pad);font-size:11px;color:var(--mut);padding-top:var(--pad);border-top:1px solid #e7e7e7}
.wr [data-selected="true"]{outline:3px solid #ffb612;outline-offset:5px;border-radius:6px}
html,body{margin:0;background:#eef0f3}
body>.wr{padding:24px 0}
@media (max-width:840px){body>.wr{padding:0}.wr .page{padding:24px 16px}.wr .kp{grid-template-columns:repeat(2,minmax(0,1fr))}.wr .exec,.wr .cols,.wr .grd,.wr .stand{grid-template-columns:minmax(0,1fr)}.wr .exec ul{border-left:0;padding-left:0}.wr .bars{--lw:120px!important}.wr .hd{flex-wrap:wrap}.wr .hd>span{text-align:left}}
@page{size:letter;margin:48px 48px 56px}
@media print{
  html,body{background:#fff}
  body>.wr{padding:0}
  .wr .page{width:auto;padding:0;margin:0}
  .wr .pbk{break-after:page;visibility:hidden;height:0;margin-bottom:calc(-1 * var(--gap))}
  .wr .apx{break-before:page}
  .wr .para,.wr .lst li{orphans:2;widows:2}
  .wr .scr{display:none!important}
  .wr [data-selected="true"]{outline:0}
}
`;
