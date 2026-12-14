import { Fragment } from "react";
import { Sheet, SheetBrand } from "@/client/components/PrintDocument";
import {
  SECONDARY_DOMAIN,
  COMPANY_NAME,
  PRODUCT_WORDMARK,
} from "@/shared/branding";
import type { ActionPlan, ActionPlanStatus } from "@/shared/action-plan";

// A dot per area in darker print shades: green is close, amber has room, coral is first to fix.
const STATUS: Record<ActionPlanStatus, { label: string; color: string }> = {
  close: { label: "Close to competitors", color: "#1d7a3e" },
  room: { label: "Room to grow", color: "#a86a00" },
  opportunity: { label: "Room to grow", color: "#a86a00" },
  fix: { label: "Fix first", color: "#c0492f" },
};

const STATUS_LEGEND: ActionPlanStatus[] = ["close", "room", "fix"];

const plain = (text: string) => text.replace(/\*\*/g, "");

/** The first number a row stresses, as its headline figure. */
const headline = (text: string) => /\*\*(.+?)\*\*/.exec(text)?.[1] ?? null;

const firstSentence = (text: string) => {
  const value = plain(text);
  const end = value.search(/[.!?](\s|$)/);
  return end === -1 ? value : value.slice(0, end + 1);
};

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const GOLD = "#ffb612";

function StepNumber({ n }: { n: number }) {
  return (
    <span
      style={{
        display: "inline-flex",
        width: 22,
        height: 22,
        borderRadius: "50%",
        background: GOLD,
        color: "#17191d",
        fontSize: 12,
        fontWeight: 600,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {n}
    </span>
  );
}

/**
 * The Action plan on two US Letter pages: the print copy of the plan page,
 * with no buttons and no Analyze with SAM. `flat` is the public share page:
 * the same content in one column, with one header and one footer.
 */
export function ActionPlanPdf({
  plan,
  flat = false,
}: {
  plan: ActionPlan & { savedAt: string };
  flat?: boolean;
}) {
  const { business } = plan;
  const references = plan.steps.flatMap((step) =>
    step.reference ? [step.reference] : [],
  );
  const uniqueReferences = [
    ...new Map(references.map((ref) => [ref.url, ref])).values(),
  ];
  const head = (page: number) => (
    <div className="hd">
      <SheetBrand />
      <span>
        Action plan · {business.name}
        <br />
        {flat
          ? `Updated ${formatDay(plan.savedAt)}`
          : `${formatDay(plan.savedAt)} · Page ${page} of 2`}
      </span>
    </div>
  );
  const foot = (
    <div className="ft">
      <span>
        Made with {PRODUCT_WORDMARK} by {COMPANY_NAME}
      </span>
      <span>{SECONDARY_DOMAIN}</span>
    </div>
  );

  return (
    <>
      <Sheet>
        {head(1)}
        <div>
          <h1 style={{ fontSize: 28 }}>{business.name}</h1>
          <p className="cap" style={{ marginTop: 4, fontSize: 14 }}>
            {[business.domain, business.area].filter(Boolean).join(" · ")}
          </p>
          <p
            style={{
              marginTop: 12,
              fontSize: 15,
              lineHeight: 1.5,
              maxWidth: "64ch",
            }}
          >
            {business.goals.length ? (
              <strong style={{ fontWeight: 600 }}>
                Goal: {business.goals.join(", ").toLowerCase()}.{" "}
              </strong>
            ) : null}
            {plan.summary}
          </p>
        </div>
        {plan.standing.length ? (
          <section className="sec">
            <h2>Where you stand today</h2>
            <p className="cap">
              Your starting point. This is where the plan begins, not a score.
            </p>
            <div className="lg">
              {STATUS_LEGEND.map((status) => (
                <span key={status}>
                  <i
                    className="dot"
                    style={{ background: STATUS[status].color }}
                  />
                  {STATUS[status].label}
                </span>
              ))}
            </div>
            <div className="kp">
              {plan.standing.map((row) => (
                <div key={row.key} className="tile">
                  <div className="sh">
                    <span className="v" style={{ fontSize: 24 }}>
                      {headline(row.text) ?? "–"}
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: 13,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <i
                      className="dot"
                      style={{ background: STATUS[row.status].color }}
                    />
                    {row.label}
                    <span className="sr-only">
                      , {STATUS[row.status].label}
                    </span>
                  </span>
                  <span className="l">{row.source}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
        {plan.steps.length ? (
          <section className="sec">
            <h2>Do these first, in order</h2>
            <table className="tb" style={{ fontSize: 13 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: 30 }}>
                    <span className="sr-only">Step number</span>
                  </th>
                  <th scope="col">Step</th>
                  <th scope="col">Why it matters</th>
                  <th scope="col">Who does it</th>
                </tr>
              </thead>
              <tbody>
                {plan.steps.map((step, index) => (
                  <tr key={step.key}>
                    <td style={{ padding: "8px 8px 8px 0" }}>
                      <StepNumber n={index + 1} />
                    </td>
                    <th scope="row" style={{ padding: "10px 12px 8px 0" }}>
                      {step.title}
                    </th>
                    <td className="mut" style={{ padding: "10px 12px 8px 0" }}>
                      {firstSentence(step.why)}
                    </td>
                    <td style={{ padding: "10px 0 8px" }}>
                      {firstSentence(step.who).replace(/\.$/, "")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="cap">
              Why each step matters and what it should change:{" "}
              {flat ? "below" : "page 2"}.
            </p>
          </section>
        ) : null}
        {flat ? null : foot}
      </Sheet>
      <Sheet>
        {flat ? null : head(2)}
        {plan.steps.length ? (
          <section className="sec">
            <h2>Step by step</h2>
            <div style={{ borderTop: "1px solid #191919" }}>
              {plan.steps.map((step, index) => (
                <div
                  key={step.key}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "30px 1fr",
                    padding: "9px 0",
                    borderBottom: "1px solid #e7e7e7",
                    breakInside: "avoid",
                  }}
                >
                  <StepNumber n={index + 1} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14.5 }}>
                      {step.title}
                    </div>
                    <div
                      style={{ marginTop: 3, fontSize: 13, lineHeight: 1.45 }}
                    >
                      <span className="mut">Why:</span> {plain(step.why)}
                      {step.reference ? (
                        <sup>
                          {uniqueReferences.findIndex(
                            (ref) => ref.url === step.reference?.url,
                          ) + 1}
                        </sup>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                      <span className="mut">Expect:</span> {plain(step.change)}
                    </div>
                    <div className="cap" style={{ marginTop: 3 }}>
                      Who: {step.who} · Track on: {step.track}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}
        {plan.later.length ? (
          <section className="sec">
            <h2>These can wait</h2>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {plan.later.map((item) => (
                <li key={item.key} style={{ padding: "4px 0", fontSize: 13 }}>
                  <strong style={{ fontWeight: 600 }}>{item.title}</strong>{" "}
                  <span className="mut">{item.text}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {uniqueReferences.length ? (
          <p className="cap" style={{ marginTop: "auto", lineHeight: 1.5 }}>
            {uniqueReferences.map((ref, index) => (
              <Fragment key={ref.url}>
                {index + 1}. {ref.label}: {ref.url.replace(/^https:\/\//, "")}
                <br />
              </Fragment>
            ))}
          </p>
        ) : null}
        {foot}
      </Sheet>
    </>
  );
}
