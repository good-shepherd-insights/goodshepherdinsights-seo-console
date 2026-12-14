/* eslint-disable max-lines, max-lines-per-function -- page-only editor orchestration stays colocated */
import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plus,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import { Textarea } from "@/client/components/ui/textarea";
import { useAnalyzeWithSam } from "@/client/features/sam/SamInsight";
import {
  makeBlockReport,
  previewBlockReport,
  saveReportTemplate,
} from "@/serverFunctions/reportTemplates";
import {
  REPORT_TEMPLATE_BRANDING,
  REPORT_TEMPLATE_SCHEDULE,
  type ReportTemplateBranding,
  type ReportTemplateSchedule,
} from "@/types/schemas/report-templates";
import {
  CHART_FORMS,
  CHART_METRICS,
  COMPARE_CHOICES,
  DEVICE_CHOICES,
  REPORT_BLOCK_GROUPS,
  REPORT_BLOCKS,
  REPORT_SOURCES,
  RUN_CHOICES,
  newBlockId,
  type ChartForm,
  type ChartMetric,
  type ReportBlock,
  type ReportBlockOptions,
  type ReportBlockType,
} from "@/shared/report-blocks";
import type { ReportTemplate } from "@/types/schemas/report-templates";

/*
 * The block template editor (Report blocks · Template editor): the page
 * order on the left, a live Letter preview on the right. Header, Title and
 * Footer are fixed; every other block can be dragged, moved with the arrows,
 * removed, or changed in its settings. Blocks come only from the library.
 */

const LETTER_W = 816;
const LETTER_H = 1056;
const PAGE_PAD = 48;
const BLOCK_GAP = 32;

type Def = (typeof REPORT_BLOCKS)[ReportBlockType];

const defOf = (type: ReportBlockType): Def => REPORT_BLOCKS[type];
const settingsOf = (type: ReportBlockType): readonly string[] =>
  ("settings" in defOf(type)
    ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- guarded by the "settings" in check
      (defOf(type) as { settings?: readonly string[] }).settings
    : undefined) ?? [];
const tilesOf = (type: ReportBlockType) =>
  ("tiles" in defOf(type)
    ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- guarded by the "tiles" in check
      (defOf(type) as { tiles?: readonly { key: string; label: string }[] })
        .tiles
    : undefined) ?? [];

/** "Rank tracking · then vs now": where a block's words or numbers come from. */
function sourceLine(block: ReportBlock) {
  const def = defOf(block.type);
  const source =
    "source" in def && def.source
      ? REPORT_SOURCES[def.source]
      : def.group === "Text"
        ? "sam" in def
          ? "Text · SAM writes it"
          : "Text · you type it"
        : def.group;
  const detail =
    block.type === "chart" && block.options?.metric
      ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an unknown metric finds no label and falls back to the hint
        (CHART_METRICS[block.options.metric as ChartMetric]?.label ?? def.hint)
      : block.subtitle || def.hint;
  return `${source} · ${detail}`;
}

/** Splits the list into Letter pages at each page break, for the list headings. */
function pagesOf(blocks: ReportBlock[]) {
  const pages: {
    breakAt: number;
    items: { index: number; block: ReportBlock }[];
  }[] = [{ breakAt: -1, items: [] }];
  blocks.forEach((block, index) => {
    if (block.type === "page_break") pages.push({ breakAt: index, items: [] });
    else pages.at(-1)?.items.push({ index, block });
  });
  return pages;
}

export function ReportTemplateEditor({
  projectId,
  template,
  onClose,
  onSaved,
}: {
  projectId: string;
  template?: ReportTemplate;
  onClose: () => void;
  onSaved: (templateId: string) => void;
}) {
  const ids = useId();
  const navigate = useNavigate();
  const analyze = useAnalyzeWithSam("Report template editor");
  const [templateId, setTemplateId] = useState(template?.id);
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [blocks, setBlocks] = useState<ReportBlock[]>(template?.blocks ?? []);
  const [branding, setBranding] = useState<ReportTemplateBranding>(
    template?.branding ?? "waypoint",
  );
  const [schedule, setSchedule] = useState<ReportTemplateSchedule>(
    template?.schedule ?? "manual",
  );
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [samAsk, setSamAsk] = useState("");
  const [dragging, setDragging] = useState<number | null>(null);

  // SAM saves a draft through save_report_template; take it when nothing
  // here is unsaved.
  const seen = useRef(template?.updatedAt);
  useEffect(() => {
    if (!template || template.updatedAt === seen.current) return;
    seen.current = template.updatedAt;
    if (dirty) return;
    setTemplateId(template.id);
    setName(template.name);
    setDescription(template.description);
    setBlocks(template.blocks);
    setBranding(template.branding);
    setSchedule(template.schedule);
  }, [template, dirty]);

  const change = (next: ReportBlock[]) => {
    setBlocks(next);
    setDirty(true);
  };
  const update = (id: string, patch: Partial<ReportBlock>) =>
    change(
      blocks.map((block) => (block.id === id ? { ...block, ...patch } : block)),
    );
  const updateOptions = (id: string, patch: Partial<ReportBlockOptions>) =>
    change(
      blocks.map((block) =>
        block.id === id
          ? { ...block, options: { ...block.options, ...patch } }
          : block,
      ),
    );
  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length || from === to) return;
    const next = [...blocks];
    const [block] = next.splice(from, 1);
    if (block) next.splice(to, 0, block);
    change(next);
  };
  const remove = (id: string) => {
    change(blocks.filter((block) => block.id !== id));
    if (selected === id) setSelected(null);
  };
  const add = (type: ReportBlockType) => {
    const id = newBlockId(blocks.map((block) => block.id));
    const block: ReportBlock = { id, type };
    const at = selected
      ? blocks.findIndex((b) => b.id === selected) + 1
      : blocks.length;
    const next = [...blocks];
    next.splice(at > 0 ? at : blocks.length, 0, block);
    change(next);
    setSelected(id);
    setPicker(false);
  };

  // The preview follows the edits, a moment after typing stops.
  const draft = useMemo(
    () => ({ blocks, name, selected, branding }),
    [blocks, name, selected, branding],
  );
  const [settled, setSettled] = useState(draft);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(draft), 400);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const preview = useQuery({
    queryKey: ["blockReportPreview", projectId, settled],
    queryFn: () =>
      previewBlockReport({
        data: {
          projectId,
          title: settled.name || "Untitled report",
          blocks: settled.blocks,
          selected: settled.selected ?? undefined,
          branding: settled.branding,
        },
      }),
    enabled: settled.blocks.length > 0,
    placeholderData: (previous) => previous,
  });

  const save = useMutation({
    mutationFn: () =>
      saveReportTemplate({
        data: {
          projectId,
          templateId,
          name: name.trim(),
          description:
            description.trim() || "A report made from report blocks.",
          blocks,
          branding,
          schedule,
        },
      }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setTemplateId(result.templateId);
      setDirty(false);
      toast.success(result.created ? "Template saved" : "Template updated");
      onSaved(result.templateId);
    },
  });

  const make = useMutation({
    mutationFn: async () => {
      let id = templateId;
      if (!id || dirty) {
        const saved = await saveReportTemplate({
          data: {
            projectId,
            templateId,
            name: name.trim(),
            description:
              description.trim() || "A report made from report blocks.",
            blocks,
            branding,
            schedule,
          },
        });
        if (!saved.ok) return saved;
        id = saved.templateId;
        setTemplateId(id);
        setDirty(false);
        onSaved(id);
      }
      return makeBlockReport({ data: { projectId, templateId: id } });
    },
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if ("reportId" in result) {
        toast.success("Report made");
        void navigate({
          to: "/p/$projectId/reports/$reportId",
          params: { projectId, reportId: result.reportId },
        });
      }
    },
  });

  const draftWithSam = () => {
    const ask = samAsk.trim();
    const base = templateId
      ? `Change my report template “${name}” (template ${templateId}): ${ask}. Keep the blocks that still fit.`
      : `Make a report template named “${name.trim() || "New report"}”${description.trim() ? ` for ${description.trim()}` : ""}: ${ask}.`;
    analyze.ask(
      "Report template editor",
      `${base} Use only blocks from list_report_blocks, set each block's data settings, and save it with save_report_template${templateId ? ` and templateId "${templateId}"` : ""} as the full ordered block list.`,
    );
  };

  const canSave = name.trim().length > 0 && blocks.length > 0;
  const pages = pagesOf(blocks);
  const count = blocks.filter((b) => b.type !== "page_break").length + 3;

  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <Button
              variant="link"
              size="sm"
              className="self-start px-0"
              onClick={onClose}
            >
              <ArrowLeft data-icon="inline-start" />
              Report templates
            </Button>
            <h1 className="text-2xl font-semibold tracking-tight">
              {name.trim() || "New template"}
            </h1>
            <p className="max-w-[70ch] text-sm text-muted-foreground">
              Reports from this template use the Waypoint report layout. Numbers
              come from your saved results; SAM writes only the words.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {analyze.button}
            <Button
              variant="outline"
              disabled={!canSave || make.isPending}
              onClick={() => make.mutate()}
            >
              Make a report now
            </Button>
            <Button
              disabled={!canSave || save.isPending}
              onClick={() => save.mutate()}
            >
              Save template
            </Button>
          </div>
        </div>

        <div className="grid items-start gap-6 min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section
            aria-label="Template"
            className="flex min-w-0 flex-col gap-6"
          >
            <div className="flex flex-col gap-2 rounded-lg border p-4">
              <Label htmlFor={`${ids}-sam`}>Make with SAM</Label>
              <div className="flex gap-2">
                <Input
                  id={`${ids}-sam`}
                  value={samAsk}
                  placeholder="e.g. A monthly rankings update for the owner, with next steps on the last page"
                  onChange={(event) => setSamAsk(event.target.value)}
                />
                <Button disabled={!samAsk.trim()} onClick={draftWithSam}>
                  Draft the blocks
                </Button>
              </div>
              <p className="text-[13px] text-muted-foreground">
                SAM picks blocks from the library and sets their data. It can’t
                make new designs. You can change anything after.
              </p>
            </div>
            {analyze.insight}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${ids}-name`}>Name</Label>
                <Input
                  id={`${ids}-name`}
                  value={name}
                  maxLength={80}
                  onChange={(event) => {
                    setName(event.target.value);
                    setDirty(true);
                  }}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${ids}-for`}>Who it’s for</Label>
                <Input
                  id={`${ids}-for`}
                  value={description}
                  maxLength={300}
                  placeholder="e.g. The owner, each month after the rank check"
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setDirty(true);
                  }}
                />
              </div>
              <Choice
                id={`${ids}-branding`}
                label="Branding"
                value={branding}
                choices={REPORT_TEMPLATE_BRANDING}
                onChange={(next) => {
                  setBranding(next);
                  setDirty(true);
                }}
              />
              <Choice
                id={`${ids}-schedule`}
                label="Makes a new report"
                value={schedule}
                choices={REPORT_TEMPLATE_SCHEDULE}
                onChange={(next) => {
                  setSchedule(next);
                  setDirty(true);
                }}
              />
            </div>

            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">
                Blocks · {count}, in page order
              </h2>
              <FixedRow label="Header" line="Shared · every page" />
              <FixedRow label="Title" line="Shared · first page" />
              {pages.map((page, p) => (
                <div key={p} className="flex flex-col gap-2">
                  {p > 0 ? (
                    <PageBreakRow
                      page={p + 1}
                      index={page.breakAt}
                      onRemove={(index) =>
                        change(blocks.filter((_, i) => i !== index))
                      }
                    />
                  ) : (
                    <p className="pt-2 text-xs font-medium text-muted-foreground">
                      Page 1
                    </p>
                  )}
                  {page.items.map(({ block, index }) => (
                    <BlockRow
                      key={block.id}
                      block={block}
                      selected={selected === block.id}
                      first={index === 0}
                      last={index === blocks.length - 1}
                      dragging={dragging === index}
                      onSelect={() =>
                        setSelected(selected === block.id ? null : block.id)
                      }
                      onUp={() => move(index, index - 1)}
                      onDown={() => move(index, index + 1)}
                      onRemove={() => remove(block.id)}
                      onDragStart={() => setDragging(index)}
                      onDragEnd={() => setDragging(null)}
                      onDrop={() => {
                        if (dragging !== null) move(dragging, index);
                        setDragging(null);
                      }}
                    >
                      {selected === block.id ? (
                        <BlockSettings
                          block={block}
                          onChange={(patch) => update(block.id, patch)}
                          onOptions={(patch) => updateOptions(block.id, patch)}
                        />
                      ) : null}
                    </BlockRow>
                  ))}
                </div>
              ))}
              <FixedRow label="Footer" line="Shared · every page" />
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setPicker(!picker)}>
                  <Plus data-icon="inline-start" />
                  Add block
                </Button>
                <Button variant="ghost" onClick={() => add("page_break")}>
                  New page
                </Button>
              </div>
              {picker ? (
                <BlockPicker
                  inTemplate={new Set(blocks.map((b) => b.type))}
                  onPick={add}
                  onClose={() => setPicker(false)}
                />
              ) : null}
            </div>
          </section>

          <section
            aria-label="Live preview"
            className="flex min-w-0 flex-col gap-2 min-[1100px]:sticky min-[1100px]:top-4"
          >
            <LetterPreview
              html={preview.data?.ok ? preview.data.html : null}
              error={
                preview.data && !preview.data.ok ? preview.data.message : null
              }
              loading={preview.isFetching}
              selected={settled.selected}
            />
          </section>
        </div>
      </div>
    </div>
  );
}

function FixedRow({ label, line }: { label: string; line: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-dashed px-4 py-2 text-sm">
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{line}</span>
      </span>
      <span className="text-xs text-muted-foreground">Always on</span>
    </div>
  );
}

function PageBreakRow({
  page,
  index,
  onRemove,
}: {
  page: number;
  index: number;
  onRemove: (index: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 pt-2">
      <p className="text-xs font-medium text-muted-foreground">Page {page}</p>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Join page ${page} to the page before`}
        onClick={() => onRemove(index)}
      >
        <X />
      </Button>
    </div>
  );
}

function BlockRow({
  block,
  selected,
  first,
  last,
  dragging,
  onSelect,
  onUp,
  onDown,
  onRemove,
  onDragStart,
  onDragEnd,
  onDrop,
  children,
}: {
  block: ReportBlock;
  selected: boolean;
  first: boolean;
  last: boolean;
  dragging: boolean;
  onSelect: () => void;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
  children?: ReactNode;
}) {
  const def = defOf(block.type);
  return (
    <div
      className={`rounded-lg border ${selected ? "border-primary" : ""} ${dragging ? "opacity-50" : ""}`}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
    >
      <div className="flex items-center gap-2 px-2 py-2">
        <span
          draggable
          role="button"
          tabIndex={-1}
          aria-label={`Drag ${def.label}`}
          className="cursor-grab text-muted-foreground"
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = "move";
            onDragStart();
          }}
          onDragEnd={onDragEnd}
        >
          <GripVertical className="size-4" />
        </span>
        <button
          type="button"
          className="flex min-w-0 flex-1 flex-col text-left"
          aria-expanded={selected}
          onClick={onSelect}
        >
          <span className="truncate text-sm font-medium">
            {block.title || def.label}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {sourceLine(block)}
          </span>
        </button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Move up"
          disabled={first}
          onClick={onUp}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Move down"
          disabled={last}
          onClick={onDown}
        >
          <ArrowDown />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${def.label}`}
          onClick={onRemove}
        >
          <X />
        </Button>
      </div>
      {children ? <div className="border-t px-4 py-4">{children}</div> : null}
    </div>
  );
}

function Choice<T extends string>({
  id,
  label,
  value,
  choices,
  onChange,
}: {
  id: string;
  label: string;
  value: T | undefined;
  choices: Record<T, string>;
  onChange: (value: T) => void;
}) {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.entries widens the keys of choices to string
  const entries = Object.entries(choices) as [T, string][];
  const current = value ?? entries[0]?.[0];
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={current}
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the select only offers keys of choices
        onValueChange={(next) => onChange(String(next) as T)}
      >
        <SelectTrigger id={id} className="w-full">
          {/* oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an unknown value falls back to itself */}
          <SelectValue>{(v: string) => choices[v as T] ?? v}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {entries.map(([key, text]) => (
            <SelectItem key={key} value={key}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const KPI_SOURCES = {
  rank: "Rank tracking",
  local: "Google Maps (Local SEO)",
  gsc: "Search Console",
  ga4: "Google Analytics",
  backlinks: "Backlinks",
  audit: "Site audit",
  ai: "AI visibility",
} as const;

// oxlint-disable-next-line complexity -- one settings panel, one branch per setting
function BlockSettings({
  block,
  onChange,
  onOptions,
}: {
  block: ReportBlock;
  onChange: (patch: Partial<ReportBlock>) => void;
  onOptions: (patch: Partial<ReportBlockOptions>) => void;
}) {
  const ids = useId();
  const settings = new Set(settingsOf(block.type));
  const def = defOf(block.type);
  const options = block.options ?? {};
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- options.source is a KPI source key once set
  const kpiSource = (options.source ?? "rank") as keyof typeof KPI_SOURCES;
  const tiles =
    block.type === "kpi"
      ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every KPI source has a <source>_kpis block
        tilesOf(`${kpiSource}_kpis` as ReportBlockType)
      : tilesOf(block.type);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an unknown metric finds no forms below
  const metric = options.metric as ChartMetric | undefined;
  const forms = metric ? CHART_METRICS[metric]?.forms : undefined;
  const sam = "sam" in def || block.type === "summary";
  const text = (
    key: "title" | "subtitle" | "author" | "name",
    label: string,
  ) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${ids}-${key}`}>{label}</Label>
      <Input
        id={`${ids}-${key}`}
        value={block[key] ?? ""}
        onChange={(event) =>
          onChange({ [key]: event.target.value || undefined })
        }
      />
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      {settings.has("title") || "source" in def ? text("title", "Title") : null}
      {settings.has("subtitle") ? text("subtitle", "Subtitle") : null}
      {block.type === "kpi" ? (
        <Choice
          id={`${ids}-source`}
          label="Data from"
          value={kpiSource}
          choices={KPI_SOURCES}
          onChange={(source) => onOptions({ source, tiles: undefined })}
        />
      ) : null}
      {block.type === "chart" ? (
        <>
          <Choice
            id={`${ids}-metric`}
            label="What it shows"
            value={metric}
            choices={
              // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.fromEntries widens the keys to string
              Object.fromEntries(
                Object.entries(CHART_METRICS).map(([key, m]) => [key, m.label]),
              ) as Record<ChartMetric, string>
            }
            onChange={(next) =>
              onOptions({ metric: next, chart: CHART_METRICS[next].forms[0] })
            }
          />
          {forms ? (
            <Choice
              id={`${ids}-chart`}
              label="Chart"
              value={options.chart}
              choices={
                // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.fromEntries widens the keys to string
                Object.fromEntries(
                  forms.map((form) => [form, CHART_FORMS[form]]),
                ) as Record<ChartForm, string>
              }
              onChange={(chart) => onOptions({ chart })}
            />
          ) : null}
        </>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {settings.has("run") ? (
          <Choice
            id={`${ids}-run`}
            label="Which run"
            value={options.run}
            choices={RUN_CHOICES}
            onChange={(run) => onOptions({ run })}
          />
        ) : null}
        {settings.has("compare") ? (
          <Choice
            id={`${ids}-compare`}
            label="Compare with"
            value={options.compare}
            choices={COMPARE_CHOICES}
            onChange={(compare) => onOptions({ compare })}
          />
        ) : null}
        {settings.has("device") ? (
          <Choice
            id={`${ids}-device`}
            label="Device"
            value={options.device === "both" ? "mobile" : options.device}
            choices={{
              mobile: DEVICE_CHOICES.mobile,
              desktop: DEVICE_CHOICES.desktop,
            }}
            onChange={(device) => onOptions({ device })}
          />
        ) : null}
        {settings.has("columns") ? (
          <Choice
            id={`${ids}-columns`}
            label="Columns"
            value={options.columns}
            choices={{
              "2": "Two equal",
              "2:1": "Wide, then narrow",
              "1:2": "Narrow, then wide",
              "3": "Three equal",
            }}
            onChange={(columns) => onOptions({ columns })}
          />
        ) : null}
        {settings.has("size") ? (
          <Choice
            id={`${ids}-size`}
            label="Height"
            value={options.size}
            choices={{ s: "16px", m: "32px", l: "48px" }}
            onChange={(size) => onOptions({ size })}
          />
        ) : null}
        {settings.has("weight") ? (
          <Choice
            id={`${ids}-weight`}
            label="Line"
            value={options.weight}
            choices={{ thin: "Thin", section: "Section" }}
            onChange={(weight) => onOptions({ weight })}
          />
        ) : null}
        {settings.has("style") ? (
          <Choice
            id={`${ids}-style`}
            label="List"
            value={options.style}
            choices={{ bullets: "Bullets", numbers: "Numbers" }}
            onChange={(style) => onOptions({ style })}
          />
        ) : null}
        {settings.has("limit") ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-limit`}>
              {block.type === "rank_trend" ? "Months" : "How many"}
            </Label>
            <Input
              id={`${ids}-limit`}
              type="number"
              min={1}
              max={500}
              value={options.limit ?? ""}
              onChange={(event) => {
                const value = Number.parseInt(event.target.value, 10);
                onOptions({
                  limit:
                    Number.isFinite(value) && value > 0
                      ? Math.min(value, 500)
                      : undefined,
                });
              }}
            />
          </div>
        ) : null}
        {settings.has("keyword") ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-keyword`}>Keyword</Label>
            <Input
              id={`${ids}-keyword`}
              value={options.keyword ?? ""}
              onChange={(event) =>
                onOptions({ keyword: event.target.value || undefined })
              }
            />
          </div>
        ) : null}
        {settings.has("author") ? text("author", "Who said it") : null}
        {settings.has("name") ? text("name", "Signed") : null}
      </div>
      {tiles.length ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-medium">Tiles, up to 4</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {tiles.map((tile) => {
              const on = options.tiles?.includes(tile.key) ?? false;
              const picked = options.tiles ?? [];
              return (
                <label
                  key={tile.key}
                  className="flex items-center gap-2 text-sm"
                >
                  <Checkbox
                    checked={on}
                    disabled={!on && picked.length >= 4}
                    onCheckedChange={(checked) =>
                      onOptions({
                        tiles: checked
                          ? [...picked, tile.key]
                          : picked.filter((key) => key !== tile.key),
                      })
                    }
                  />
                  {tile.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      {settings.has("competitors") ? (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={options.competitors ?? false}
            onCheckedChange={(checked) =>
              onOptions({ competitors: Boolean(checked) })
            }
          />
          Show competitors too (needs competitors in Context)
        </label>
      ) : null}
      {settings.has("appendix") ? (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={options.appendix !== false}
            onCheckedChange={(checked) =>
              onOptions({ appendix: Boolean(checked) })
            }
          />
          Put the full list in an appendix when it’s cut
        </label>
      ) : null}
      {sam ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${ids}-prompt`}>What SAM should say</Label>
          <Textarea
            id={`${ids}-prompt`}
            rows={3}
            value={block.prompt ?? ""}
            onChange={(event) =>
              onChange({ prompt: event.target.value || undefined })
            }
          />
          <p className="text-[13px] text-muted-foreground">
            SAM only writes the words. Every number comes from a data block in
            this report.
          </p>
        </div>
      ) : null}
      {settings.has("text") ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${ids}-text`}>
            {sam ? "Or type it yourself" : "Text"}
          </Label>
          <Textarea
            id={`${ids}-text`}
            rows={4}
            value={block.text ?? ""}
            onChange={(event) =>
              onChange({ text: event.target.value || undefined })
            }
          />
        </div>
      ) : null}
      {settings.has("items") ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${ids}-items`}>Items, one per line</Label>
          <Textarea
            id={`${ids}-items`}
            rows={4}
            value={(block.items ?? []).join("\n")}
            onChange={(event) => {
              const items = event.target.value.split("\n");
              onChange({
                items: items.some((item) => item.trim()) ? items : undefined,
              });
            }}
          />
        </div>
      ) : null}
      {settings.has("terms") ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${ids}-terms`}>
            Terms, one per line as “Term: what it means”
          </Label>
          <Textarea
            id={`${ids}-terms`}
            rows={4}
            value={(block.terms ?? [])
              .map((t) => `${t.term}: ${t.definition}`)
              .join("\n")}
            onChange={(event) => {
              const terms = event.target.value.split("\n").flatMap((line) => {
                const at = line.indexOf(":");
                const term = at > 0 ? line.slice(0, at).trim() : "";
                const definition = at > 0 ? line.slice(at + 1).trim() : "";
                return term && definition ? [{ term, definition }] : [];
              });
              onChange({ terms: terms.length ? terms : undefined });
            }}
          />
        </div>
      ) : null}
      <p className="text-[13px] text-muted-foreground">
        No data, old data or a failed run follow the block rules: left out of
        the PDF, dated, or the previous run shown.
      </p>
    </div>
  );
}

function BlockPicker({
  inTemplate,
  onPick,
  onClose,
}: {
  inTemplate: Set<ReportBlockType>;
  onPick: (type: ReportBlockType) => void;
  onClose: () => void;
}) {
  const ids = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.entries widens the keys of REPORT_BLOCKS to string
  const all = Object.entries(REPORT_BLOCKS) as [ReportBlockType, Def][];
  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Add a block</h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={`${ids}-q`}
          aria-label="Search blocks"
          className="pl-8"
          placeholder="Only blocks from the Report blocks library"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        {REPORT_BLOCK_GROUPS.map((group) => {
          const items = all.filter(
            ([type, def]) =>
              def.group === group &&
              (!q ||
                `${def.label} ${def.hint} ${type}`.toLowerCase().includes(q)),
          );
          if (items.length === 0) return null;
          const expanded = Boolean(q) || open === group;
          return (
            <div key={group} className="flex flex-col gap-1">
              <button
                type="button"
                className="flex items-center justify-between rounded-md px-2 py-1 text-left text-sm font-medium hover:bg-muted"
                aria-expanded={expanded}
                onClick={() => setOpen(open === group ? null : group)}
              >
                {group}
                <span className="text-xs text-muted-foreground">
                  {items.length}
                </span>
              </button>
              {expanded
                ? items.map(([type, def]) => (
                    <button
                      key={type}
                      type="button"
                      className="ml-2 flex items-center justify-between gap-4 rounded-md px-2 py-2 text-left hover:bg-muted"
                      onClick={() => onPick(type)}
                    >
                      <span className="min-w-0">
                        <span className="block text-sm">{def.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {def.hint}
                        </span>
                      </span>
                      {inTemplate.has(type) ? (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          In this template
                        </span>
                      ) : null}
                    </button>
                  ))
                : null}
            </div>
          );
        })}
      </div>
      <p className="text-[13px] text-muted-foreground">
        Adding drops the block under the one you’re editing. Data blocks whose
        tool you haven’t run yet are still listed and fill in once you run it.
      </p>
    </div>
  );
}

/**
 * The report on Letter pages: the server's page, cut into pages here by
 * measuring each block (page breaks and the 960px of a page's content), with
 * the header and footer on every page, the way the PDF prints it.
 */
function LetterPreview({
  html,
  error,
  loading,
  selected,
}: {
  html: string | null;
  error: string | null;
  loading: boolean;
  selected: string | null;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [pages, setPages] = useState<HTMLElement[][]>([]);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScale(Math.min(1, entry.contentRect.width / LETTER_W));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const paginate = () => {
    const doc = frame.current?.contentDocument;
    const root = doc?.querySelector<HTMLElement>(".wr .page");
    if (!doc || !root) return;
    const style = doc.createElement("style");
    style.textContent = `html,body{background:#fff!important}body>.wr{padding:0!important}.wr .page{width:${LETTER_W}px!important;height:${LETTER_H}px;overflow:hidden}.wr .page>.ft{margin-top:auto}.wr .pbk{display:none!important}`;
    doc.head.appendChild(style);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the report page's children are HTML elements
    const kids = [...root.children] as HTMLElement[];
    const header = kids.find((el) => el.dataset.block === "header");
    const footer = kids.find((el) => el.dataset.block === "footer");
    const body = kids.filter((el) => el !== header && el !== footer);
    const room =
      LETTER_H -
      2 * PAGE_PAD -
      (header?.offsetHeight ?? 0) -
      (footer?.offsetHeight ?? 0) -
      2 * BLOCK_GAP;
    const out: HTMLElement[][] = [[]];
    let used = 0;
    for (const el of body) {
      const current = out.at(-1) ?? [];
      if (el.dataset.type === "page_break") {
        if (current.length) {
          out.push([]);
          used = 0;
        }
        continue;
      }
      const height = el.offsetHeight + (current.length ? BLOCK_GAP : 0);
      if (current.length && used + height > room) {
        out.push([el]);
        used = el.offsetHeight;
      } else {
        current.push(el);
        used += height;
      }
    }
    const list = out.filter((p) => p.length);
    setPages(list);
    const at = selected
      ? list.findIndex((p) => p.some((el) => el.dataset.block === selected))
      : -1;
    setPage((current) =>
      at >= 0 ? at : Math.min(current, Math.max(0, list.length - 1)),
    );
  };

  useEffect(() => {
    const showing = new Set(pages[page] ?? []);
    for (const list of pages)
      for (const el of list) el.style.display = showing.has(el) ? "" : "none";
  }, [pages, page]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Preview</h2>
        <div className="flex items-center gap-1 text-sm">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Page before"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </Button>
          <span className="tabular-nums">
            Page {pages.length ? page + 1 : 0} of {pages.length}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next page"
            disabled={page >= pages.length - 1}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      <div
        ref={box}
        className="w-full overflow-hidden rounded-md border bg-white"
        style={{ height: LETTER_H * scale }}
      >
        {html ? (
          <iframe
            ref={frame}
            title="Letter preview"
            sandbox="allow-same-origin"
            srcDoc={html}
            onLoad={paginate}
            style={{
              width: LETTER_W,
              height: LETTER_H,
              border: 0,
              transform: `scale(${scale})`,
              transformOrigin: "0 0",
              opacity: loading ? 0.6 : 1,
            }}
          />
        ) : (
          <p className="p-6 text-sm text-muted-foreground">
            {error ??
              (loading
                ? "Drawing the preview…"
                : "Add a block to see the report.")}
          </p>
        )}
      </div>
      <p className="text-[13px] text-muted-foreground">
        US Letter, with your latest saved data. The outlined block is the one
        you’re editing. SAM’s words are written when a report is made.
      </p>
    </div>
  );
}
