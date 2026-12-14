import type { CSSProperties, ReactNode } from "react";
import {
  Bar,
  Facts,
  Sheet,
  SheetBrand,
} from "@/client/components/PrintDocument";
import type { DomainOverviewReportData } from "@/server/features/domain/services/domainOverviewReport";
import { SECONDARY_DOMAIN } from "@/shared/branding";

const BLUE = "#257de0";
const num = (value: number | null) =>
  value === null ? "–" : Math.round(value).toLocaleString("en-US");
const day = (iso: string, month: "short" | "long") =>
  new Date(iso).toLocaleDateString("en-US", {
    month,
    day: "numeric",
    year: "numeric",
  });

/**
 * A site's Domain Overview on two US Letter pages: its numbers and top
 * keywords, then its top pages. Drawn from saved results only.
 */
export function DomainOverviewReportDocument({
  data,
}: {
  data: DomainOverviewReportData;
}) {
  const { domain, area, keywords, pages } = data;
  const shortDay = day(data.savedAt, "short");
  const longDay = day(data.savedAt, "long");
  const maxTraffic = Math.max(...pages.map((p) => p.organicTraffic ?? 0), 0);
  const share = (traffic: number | null) =>
    traffic === null || !data.organicTraffic
      ? "–"
      : `${Math.round((traffic / data.organicTraffic) * 100)}%`;

  const sheet = (name: string, page: number, body: ReactNode) => (
    <Sheet key={name}>
      <div className="hd">
        <SheetBrand />
        <span>
          Domain overview · {domain}
          <br />
          {shortDay} · {name}
        </span>
      </div>
      {body}
      <div className="ft">
        <span>
          Prepared for {domain} · {SECONDARY_DOMAIN}
        </span>
        <span>Page {page} of 2</span>
      </div>
    </Sheet>
  );

  return (
    <>
      {sheet(
        "Overview",
        1,
        <>
          <div>
            <h1>Domain overview: {domain}</h1>
            <p className="cap" style={{ marginTop: 4, fontSize: 13 }}>
              {area ? `${area} · ` : ""}saved {longDay}
            </p>
          </div>
          <div className="kp">
            <div className="tile">
              <span className="l">Estimated organic traffic</span>
              <span className="v">
                {num(data.organicTraffic)}
                <small> a month</small>
              </span>
              <span className="s">Visits from Google, estimated</span>
            </div>
            <div className="tile">
              <span className="l">Organic keywords</span>
              <span className="v">{num(data.organicKeywords)}</span>
              <span className="s">Searches it shows up for</span>
            </div>
            <div className="tile">
              <span className="l">Pages with search traffic</span>
              <span className="v">{num(data.pagesTotal)}</span>
              <span className="s">Pages that get visits from Google</span>
            </div>
          </div>
          <div className="sec">
            <div className="sh">
              <h2>Top keywords</h2>
              {keywords.length ? (
                <span className="cap">
                  Top {keywords.length} of {num(data.organicKeywords)} by
                  traffic
                </span>
              ) : null}
            </div>
            {keywords.length ? (
              <table className="tb">
                <thead>
                  <tr>
                    <th style={{ width: "22%" }}>Keyword</th>
                    <th className="r" style={{ width: "8%" }}>
                      Position
                    </th>
                    <th className="r" style={{ width: "10%" }}>
                      Searches a month
                    </th>
                    <th className="r" style={{ width: "8%" }}>
                      Traffic
                    </th>
                    <th className="r" style={{ width: "9%" }}>
                      Cost per click
                    </th>
                    <th className="r" style={{ width: "9%" }}>
                      Difficulty
                    </th>
                    <th style={{ width: "34%", paddingLeft: 12 }}>Page</th>
                  </tr>
                </thead>
                <tbody>
                  {keywords.map((row) => (
                    <tr key={row.keyword}>
                      <td>{row.keyword}</td>
                      <td className="r">{num(row.position)}</td>
                      <td className="r">{num(row.searchVolume)}</td>
                      <td className="r">{num(row.traffic)}</td>
                      <td className="r">
                        {row.cpc === null ? "–" : `$${row.cpc.toFixed(2)}`}
                      </td>
                      <td className="r">{num(row.keywordDifficulty)}</td>
                      <td
                        className="mut"
                        style={{ overflowWrap: "anywhere", paddingLeft: 12 }}
                      >
                        {row.relativeUrl ?? row.url ?? "–"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="cap">
                No keyword list is saved for this site yet. Open its Top
                keywords tab in Domain Overview to save one.
              </p>
            )}
          </div>
        </>,
      )}
      {sheet(
        "Top pages",
        2,
        <>
          <div>
            <h1>Top pages</h1>
            <p className="cap" style={{ marginTop: 4, fontSize: 13 }}>
              The pages on {domain} that bring in the most visits from Google.
            </p>
          </div>
          {pages.length ? (
            <>
              <div className="sec">
                <div className="sh">
                  <h2>Traffic by page</h2>
                  <span className="cap">Estimated visits a month</span>
                </div>
                <div
                  className="bars"
                  style={{ "--lw": "340px" } as CSSProperties}
                >
                  {pages.map((row) => (
                    <Bar
                      key={row.page}
                      name={row.relativePath ?? row.page}
                      value={Math.round(row.organicTraffic ?? 0)}
                      max={maxTraffic}
                      color={BLUE}
                    />
                  ))}
                </div>
              </div>
              <div className="sec">
                <div className="sh">
                  <h2>Each page</h2>
                  <span className="cap">
                    Top {pages.length} of {num(data.pagesTotal)} by traffic
                  </span>
                </div>
                <table className="tb">
                  <thead>
                    <tr>
                      <th style={{ width: "52%" }}>Page</th>
                      <th className="r">Traffic</th>
                      <th className="r">Share of traffic</th>
                      <th className="r">Keywords</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pages.map((row) => (
                      <tr key={row.page}>
                        <td style={{ overflowWrap: "anywhere" }}>
                          {row.relativePath ?? row.page}
                        </td>
                        <td className="r">{num(row.organicTraffic)}</td>
                        <td className="r">{share(row.organicTraffic)}</td>
                        <td className="r">{num(row.keywords)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="cap">
              No page list is saved for this site yet. Open its Top pages tab in
              Domain Overview to save one.
            </p>
          )}
          <div className="sec">
            <h2>About this overview</h2>
            <Facts
              columns={3}
              items={[
                ["Website", domain],
                ["Area", area ?? "–"],
                ["Saved", longDay],
                ["Keywords saved", num(data.organicKeywords)],
                ["Pages saved", num(data.pagesTotal)],
              ]}
            />
            <p className="cap">
              Traffic and keyword counts are Google estimates
              {area ? ` for ${area}` : ""}, from the Domain Overview saved on{" "}
              {longDay}. Opening or sharing this report does not run a new
              search.
            </p>
          </div>
        </>,
      )}
    </>
  );
}
