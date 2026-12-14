import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { FileDown, Share2 } from "lucide-react";
import { PageHeader } from "@/client/components/PageHeader";
import {
  PrintDocumentStyles,
  usePrintDocument,
} from "@/client/components/PrintDocument";
import { QueryError } from "@/client/components/QueryState";
import { SkeletonCard } from "@/client/components/SkeletonPresets";
import { Button } from "@/client/components/ui/button";
import { useDocumentShare } from "@/client/features/reports/shared";
import { usesBetterAuthClient } from "@/lib/auth-mode";
import type { ReportMetadata } from "@/types/schemas/reports";

/**
 * A Letter document report page (the Site audit report, the Domain Overview
 * report): its pages on screen, Analyze with SAM, Download PDF, and Share,
 * which saves the document to Reports and opens its Share dialog. Built from
 * saved data only, so opening it costs nothing.
 */
export function DocumentReportPage({
  projectId,
  title,
  description,
  backLink,
  query,
  document,
  prepareShare,
  shareBlocked,
}: {
  projectId: string;
  title: string;
  description: string;
  backLink: ReactNode;
  query: UseQueryResult;
  document: () => ReactNode;
  prepareShare: () => Promise<ReportMetadata>;
  /** Why Share is off for now, if it is. */
  shareBlocked?: string;
}) {
  const pdf = usePrintDocument(document);
  // Links need Better Auth accounts (shareAccess.ts), like the Reports page.
  const canShare = usesBetterAuthClient();
  const share = useDocumentShare(projectId, prepareShare);

  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <PageHeader
          backLink={backLink}
          title={title}
          sam={title}
          description={description}
          actions={
            <>
              <Button
                variant={canShare ? "outline" : "default"}
                disabled={!query.data}
                onClick={pdf.print}
              >
                <FileDown data-icon="inline-start" />
                Download PDF
              </Button>
              {canShare ? (
                <Button
                  disabled={!query.data || Boolean(shareBlocked)}
                  title={shareBlocked}
                  pending={share.pending}
                  onClick={share.open}
                >
                  <Share2 data-icon="inline-start" />
                  Share
                </Button>
              ) : null}
            </>
          }
        />
        {query.isPending ? (
          <SkeletonCard />
        ) : query.isError ? (
          <QueryError
            cause={query.error}
            fallback="We couldn't load this report."
            onRetry={() => void query.refetch()}
            isRetrying={query.isFetching}
          />
        ) : (
          // The pages keep their paper size; narrow screens scroll sideways.
          <div className="overflow-x-auto rounded-xl bg-muted/40 py-6">
            <PrintDocumentStyles />
            <div className="wp-doc">{document()}</div>
          </div>
        )}
      </div>
      {pdf.portal}
      {share.dialog}
    </div>
  );
}
