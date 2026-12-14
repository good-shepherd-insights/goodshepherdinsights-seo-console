import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/client/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/client/components/ui/card";
import { Label } from "@/client/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import { Textarea } from "@/client/components/ui/textarea";
import {
  reportsQueryKey,
  reportTemplatesQueryKey,
} from "@/client/features/reports/shared";
import { useAnalyzeWithSam } from "@/client/features/sam/SamInsight";
import {
  getSamReportSuggestions,
  listReports,
} from "@/serverFunctions/reports";
import { listReportTemplates } from "@/serverFunctions/reportTemplates";
import { REPORT_APP_LIST_LIMIT } from "@/types/schemas/reports";

type Kind = "report" | "template";

const COPY = {
  report: {
    card: "Make a report with SAM",
    title: "Make a report with SAM",
    placeholder:
      "e.g. A one-page summary of this month’s Google Maps rankings for my office manager",
    button: "Create report",
    note: "SAM picks a template, fills its blocks from this project’s saved results, writes the words and saves the report below. It asks before anything that costs credits.",
  },
  template: {
    card: "Make a template with SAM",
    title: "Make a template with SAM",
    placeholder:
      "e.g. A monthly update for my clients: rankings first, then what we fixed, in a friendly tone, signed by me",
    button: "Create template",
    note: "SAM lays out the blocks in page order: numbers, charts, tables and the text it writes. You can move, change or remove any block after.",
  },
} as const;

const hiddenKey = (projectId: string, kind: Kind) =>
  `waypoint:sam-suggests-hidden:${kind}:${projectId}`;

/** What SAM is asked, from the description and what it starts from. */
function promptFor(
  kind: Kind,
  description: string,
  start:
    | { from: "description" }
    | { from: "report"; id: string; title: string }
    | { from: "template"; id: string; name: string },
) {
  const ask = description.trim();
  if (kind === "report") {
    const base =
      start.from === "report"
        ? `Make a report starting from my last report, “${start.title}” (report ${start.id}): keep its layout and bring it up to date with the latest data.`
        : start.from === "template"
          ? `Make a report from my report template “${start.name}” (template ${start.id}).`
          : "Make a report from the report template that fits best, or save a new block template first if none fits.";
    return `${base}${ask ? ` ${ask}` : ""} Use get_block_report_data, then make_block_report.`;
  }
  const base =
    start.from === "report"
      ? `Make a report template based on my last report, “${start.title}” (report ${start.id}).`
      : start.from === "template"
        ? `Make a new report template starting from my template “${start.name}” (template ${start.id}).`
        : "Make a report template.";
  return `${base}${ask ? ` ${ask}` : ""} Read list_report_blocks, then save it with save_report_template as an ordered list of blocks.`;
}

/**
 * "Make a report/template with SAM" and "SAM suggests", above the Reports and
 * Report templates tables. Both ask SAM through Analyze with SAM, so its
 * answer and any go-ahead show under the panels.
 */
export function SamCreatePanels({
  projectId,
  kind,
}: {
  projectId: string;
  kind: Kind;
}) {
  const copy = COPY[kind];
  const analyze = useAnalyzeWithSam(copy.card);
  const ids = useId();
  const [description, setDescription] = useState("");
  const [from, setFrom] = useState("description");
  const [hidden, setHidden] = useState(
    () => window.localStorage.getItem(hiddenKey(projectId, kind)) === "1",
  );

  // The same queries the two tables read, so they share one request.
  const reports = useQuery({
    queryKey: reportsQueryKey(projectId),
    queryFn: () =>
      listReports({ data: { projectId, limit: REPORT_APP_LIST_LIMIT } }),
    staleTime: 0,
  });
  const templates = useQuery({
    queryKey: reportTemplatesQueryKey(projectId),
    queryFn: () => listReportTemplates({ data: { projectId } }),
    staleTime: 0,
  });
  const suggestions = useQuery({
    queryKey: ["samReportSuggestions", projectId, kind],
    queryFn: () => getSamReportSuggestions({ data: { projectId, kind } }),
    enabled: !hidden,
  });

  const lastReport = reports.data?.reports[0];
  const options = [
    { value: "description", label: "Just my description" },
    ...(lastReport
      ? [{ value: "report", label: `My last report: ${lastReport.title}` }]
      : []),
    ...(templates.data?.templates ?? []).map((template) => ({
      value: `template:${template.id}`,
      label: `Template: ${template.name}`,
    })),
  ];
  const picked = options.some((option) => option.value === from)
    ? from
    : "description";
  const template = picked.startsWith("template:")
    ? templates.data?.templates.find(
        (item) => item.id === picked.slice("template:".length),
      )
    : undefined;
  const canCreate = picked !== "description" || description.trim() !== "";

  const create = () => {
    const prompt = promptFor(
      kind,
      description,
      picked === "report" && lastReport
        ? { from: "report", id: lastReport.id, title: lastReport.title }
        : template
          ? { from: "template", id: template.id, name: template.name }
          : { from: "description" },
    );
    analyze.ask(copy.card, prompt);
  };

  const setHiddenSaved = (next: boolean) => {
    if (next) window.localStorage.setItem(hiddenKey(projectId, kind), "1");
    else window.localStorage.removeItem(hiddenKey(projectId, kind));
    setHidden(next);
  };

  const list = suggestions.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-stretch gap-4">
        <Card size="lg" className="min-w-0 flex-[1_1_440px]">
          <CardHeader>
            <CardTitle>
              <h2>{copy.title}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${ids}-description`}>What do you want?</Label>
              <Textarea
                id={`${ids}-description`}
                rows={4}
                value={description}
                placeholder={copy.placeholder}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-1.5">
                <Label htmlFor={`${ids}-from`}>Start from</Label>
                <Select
                  value={picked}
                  onValueChange={(value) => setFrom(String(value))}
                >
                  <SelectTrigger id={`${ids}-from`} className="w-full">
                    <SelectValue>
                      {(value: string) =>
                        options.find((option) => option.value === value)
                          ?.label ?? "Just my description"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button disabled={!canCreate} onClick={create}>
                {copy.button}
              </Button>
            </div>
            <p className="text-[13px] text-muted-foreground">{copy.note}</p>
          </CardContent>
        </Card>

        {hidden ? null : (
          <Card size="lg" className="min-w-0 flex-[1_1_440px]">
            <CardHeader>
              <CardTitle>
                <h2>SAM suggests</h2>
              </CardTitle>
              <CardDescription>
                From what’s already in this project. One click and SAM writes
                it.
              </CardDescription>
              <CardAction>
                <Button
                  variant="ghost"
                  className="text-muted-foreground"
                  onClick={() => setHiddenSaved(true)}
                >
                  Hide
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              {suggestions.isPending ? (
                <p className="text-sm text-muted-foreground">Looking…</p>
              ) : list.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nothing yet. Run a site audit, rank tracking or a Google Maps
                  check, and SAM suggests reports from it.
                </p>
              ) : (
                <ul>
                  {list.map((suggestion) => (
                    <li
                      key={suggestion.key}
                      className="flex items-start gap-4 border-t border-border py-3.5 first:border-t-0"
                    >
                      <div className="min-w-0 flex-auto">
                        <span className="block font-medium">
                          {suggestion.title}
                        </span>
                        <span className="mt-0.5 block text-sm text-muted-foreground">
                          {suggestion.reason}
                        </span>
                      </div>
                      <Button
                        variant="outline"
                        aria-label={`Create ${suggestion.title}`}
                        onClick={() =>
                          analyze.ask(copy.card, suggestion.prompt)
                        }
                      >
                        Create
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>
      {hidden ? (
        <Button
          variant="link"
          size="sm"
          className="self-start px-0"
          onClick={() => setHiddenSaved(false)}
        >
          Show SAM suggests
        </Button>
      ) : null}
      {analyze.insight}
    </div>
  );
}
