import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { LoaderCircle, Plus } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import {
  WebsiteCompetitorRow,
  type WebsiteCompetitor,
} from "./WebsiteCompetitorRow";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Card, CardContent } from "@/client/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/client/components/ui/field";
import { Input } from "@/client/components/ui/input";
import { Textarea } from "@/client/components/ui/textarea";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
} from "@/client/components/ui/table";
import type {
  SaveProjectWebsiteSetup,
  WebsiteResearch,
} from "@/types/schemas/projectWebsite";

export function WebsiteSetupReview({
  projectId,
  research,
  draftedOverview = false,
  title,
  bare = false,
  children,
  saving,
  error,
  onSave,
  onBack,
}: {
  projectId: string;
  research: WebsiteResearch;
  /** The overview was drafted from the website now, so the user checks it. */
  draftedOverview?: boolean;
  title?: string;
  /** Inside another card, such as onboarding's: no card of its own. */
  bare?: boolean;
  /** More questions, shown after the drafts and competitors. */
  children?: ReactNode;
  saving: boolean;
  error: boolean;
  onSave: (accepted: Omit<SaveProjectWebsiteSetup, "projectId">) => void;
  /** Omit when there is no earlier step to return to. */
  onBack?: () => void;
}) {
  const [brandName, setBrandName] = useState(research.name);
  const [competitors, setCompetitors] = useState<WebsiteCompetitor[]>(
    research.competitors.map(({ name, domain, notes }) => ({
      id: crypto.randomUUID(),
      name,
      domain,
      notes,
    })),
  );
  const [editing, setEditing] = useState<string | null>(null);
  // Only drafts are shown; a saved section is never overwritten here.
  const [drafts, setDrafts] = useState({
    overview: research.overview,
    positioning: research.positioning ?? "",
    writingPreferences: research.writingPreferences ?? "",
  });
  const draftFields = (
    [
      ["overview", "What you sell, to whom and where", draftedOverview],
      [
        "positioning",
        "What makes you different",
        research.positioning !== undefined,
      ],
      [
        "writingPreferences",
        "How you write",
        research.writingPreferences !== undefined,
      ],
    ] as const
  ).filter(([, , shown]) => shown);
  const form = (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          name: brandName.trim(),
          domain: research.domain,
          overview: drafts.overview.trim() || research.overview,
          positioning: drafts.positioning.trim() || undefined,
          writingPreferences: drafts.writingPreferences.trim() || undefined,
          suggestedTopics: research.suggestedTopics,
          suggestedKeywords: research.suggestedKeywords,
          competitors: competitors.map(({ name, domain, notes }) => ({
            name,
            domain,
            notes,
          })),
        });
      }}
    >
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {title ??
            (research.preserveCompetitors
              ? "Complete project setup"
              : "Edit your brand and competitors")}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          You can edit your{" "}
          <Link
            to="/p/$projectId/context"
            params={{ projectId }}
            className="text-foreground underline underline-offset-4"
          >
            project context
          </Link>{" "}
          at any time.
        </p>
      </div>
      <fieldset disabled={saving} className="min-w-0 space-y-5">
        <Field>
          <FieldLabel htmlFor="setup-brand-name">Brand name</FieldLabel>
          <Input
            id="setup-brand-name"
            value={brandName}
            onChange={(event) => setBrandName(event.target.value)}
            maxLength={120}
            required
          />
          <FieldDescription>
            We look for this name in AI answers.
          </FieldDescription>
        </Field>
        {draftFields.map(([key, label]) => (
          <Field key={key}>
            <FieldLabel htmlFor={`setup-${key}`}>{label}</FieldLabel>
            <Textarea
              id={`setup-${key}`}
              value={drafts[key]}
              onChange={(event) =>
                setDrafts({ ...drafts, [key]: event.target.value })
              }
              rows={4}
              maxLength={4000}
            />
            <FieldDescription>
              From your website. Edit anything that’s wrong.
            </FieldDescription>
          </Field>
        ))}
        {research.preserveCompetitors ? (
          <p className="text-sm text-muted-foreground">
            We’ll use the competitors already saved in your project context.
          </p>
        ) : (
          <div className="space-y-2">
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Website</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {competitors.map((competitor, index) => (
                    <WebsiteCompetitorRow
                      key={competitor.id}
                      competitor={competitor}
                      index={index}
                      editing={editing === competitor.id}
                      onChange={(changed) =>
                        setCompetitors(
                          competitors.map((row) =>
                            row.id === changed.id ? changed : row,
                          ),
                        )
                      }
                      onEdit={() =>
                        setEditing(
                          editing === competitor.id ? null : competitor.id,
                        )
                      }
                      onRemove={() =>
                        setCompetitors(
                          competitors.filter((row) => row.id !== competitor.id),
                        )
                      }
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={competitors.length >= 100}
              onClick={() => {
                const id = crypto.randomUUID();
                setCompetitors([
                  ...competitors,
                  { id, name: "", domain: "", notes: "" },
                ]);
                setEditing(id);
              }}
            >
              <Plus className="size-4" /> Add competitor
            </Button>
          </div>
        )}
        {children}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              We couldn’t save your project. Check the competitor names and
              websites, then try again.
            </AlertDescription>
          </Alert>
        )}
        <div className="flex items-center justify-between gap-3">
          {onBack ? (
            <Button type="button" variant="outline" onClick={onBack}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="submit"
            disabled={
              !brandName.trim() ||
              (draftedOverview && !drafts.overview.trim()) ||
              competitors.some((row) => !row.name.trim() || !row.domain.trim())
            }
          >
            {saving && <LoaderCircle className="size-4 animate-spin" />}{" "}
            Continue
          </Button>
        </div>
      </fieldset>
    </form>
  );
  return bare ? (
    form
  ) : (
    <Card className="w-full max-w-3xl py-6 md:py-8">
      <CardContent className="px-6 md:px-8">{form}</CardContent>
    </Card>
  );
}
