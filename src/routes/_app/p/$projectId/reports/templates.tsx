import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import { QueryState } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import { ReportTemplateEditor } from "@/client/features/reports/ReportTemplateEditor";
import { ReportTemplatesList } from "@/client/features/reports/ReportTemplatesList";
import { SamCreatePanels } from "@/client/features/reports/SamCreatePanels";
import {
  reportsQueryKey,
  reportTemplatesQueryKey,
} from "@/client/features/reports/shared";
import { captureClientEvent } from "@/client/lib/posthog";
import {
  addStarterReportTemplate,
  deleteReportTemplate,
  listReportTemplates,
} from "@/serverFunctions/reportTemplates";
import type { ReportTemplate } from "@/types/schemas/report-templates";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute("/_app/p/$projectId/reports/templates")({
  head: () =>
    pageHead(
      "Report templates",
      "Report layouts made of blocks: numbers, charts, tables and the words SAM writes.",
    ),
  // `edit` opens that template's editor, as after Add to report.
  validateSearch: z.object({ edit: z.string().min(1).optional() }),
  component: ReportTemplatesPage,
});

function ReportTemplatesPage() {
  const { projectId } = Route.useParams();
  const { edit } = Route.useSearch();
  const queryClient = useQueryClient();
  // `{}` opens the editor for a new template; `{ templateId }` for an edit.
  const [form, setForm] = useState<{ templateId?: string } | null>(
    edit ? { templateId: edit } : null,
  );
  const [pendingDelete, setPendingDelete] = useState<ReportTemplate | null>(
    null,
  );

  const templatesQuery = useQuery({
    queryKey: reportTemplatesQueryKey(projectId),
    queryFn: () => listReportTemplates({ data: { projectId } }),
    staleTime: 0,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: reportTemplatesQueryKey(projectId),
    });
    // The reports list renders the template name in its Type column.
    void queryClient.invalidateQueries({
      queryKey: reportsQueryKey(projectId),
    });
  };

  const deleteMutation = useMutation({
    mutationFn: (templateId: string) =>
      deleteReportTemplate({ data: { projectId, templateId } }),
    onSuccess: (_result, templateId) => {
      captureClientEvent("report_template:deleted", {
        project_id: projectId,
        template_id: templateId,
      });
      toast.success("Template deleted");
      setPendingDelete(null);
      invalidate();
    },
  });

  const starterMutation = useMutation({
    mutationFn: () => addStarterReportTemplate({ data: { projectId } }),
    onSuccess: (result) => {
      invalidate();
      setForm({ templateId: result.templateId });
    },
  });

  if (form) {
    const editing = form.templateId
      ? templatesQuery.data?.templates.find((t) => t.id === form.templateId)
      : undefined;
    // An edit waits for the list, so the editor starts from the saved blocks.
    if (form.templateId && !editing) return null;
    return (
      <ReportTemplateEditor
        key={form.templateId ?? "new"}
        projectId={projectId}
        template={editing}
        onClose={() => setForm(null)}
        onSaved={(templateId) => {
          invalidate();
          if (!form.templateId) setForm({ templateId });
        }}
      />
    );
  }

  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <PageHeader
          backLink={
            <BackLink to="/p/$projectId/reports" params={{ projectId }}>
              Reports
            </BackLink>
          }
          title="Report templates"
          sam="Report templates"
          description="Reusable report layouts made of blocks: numbers, charts and tables from your saved results, and the words SAM writes around them."
          actions={
            <>
              <Button
                variant="outline"
                disabled={starterMutation.isPending}
                onClick={() => starterMutation.mutate()}
              >
                Monthly ranking report
              </Button>
              <Button onClick={() => setForm({})}>
                <Plus data-icon="inline-start" />
                New template
              </Button>
            </>
          }
        />

        <SamCreatePanels projectId={projectId} kind="template" />

        <QueryState
          query={templatesQuery}
          errorFallback="Failed to load templates"
        >
          {(data) => (
            <ReportTemplatesList
              templates={data.templates}
              onEdit={(template) => setForm({ templateId: template.id })}
              onDelete={setPendingDelete}
            />
          )}
        </QueryState>
      </div>

      {pendingDelete ? (
        <ConfirmDialog
          title={`Delete \u201c${pendingDelete.name}\u201d?`}
          confirmLabel="Delete template"
          destructive
          pending={deleteMutation.isPending}
          onClose={() => setPendingDelete(null)}
          onConfirm={() => deleteMutation.mutate(pendingDelete.id)}
        >
          Reports already written from it are not affected.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
