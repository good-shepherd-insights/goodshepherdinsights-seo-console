import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CardShell } from "@/client/components/CardShell";
import { Button } from "@/client/components/ui/button";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  forgetGoogleWriteGrant,
  getGoogleWriteAccess,
} from "@/serverFunctions/googleWrites";
import { PRODUCT_NAME } from "@/shared/branding";
import type { GoogleWriteKind } from "@/shared/gsc";

const LABELS: Record<GoogleWriteKind, string> = {
  sitemap: "Submit sitemaps",
  indexing: "Submit job and livestream pages",
};

/** "Take this back" for the Google write permissions given on this project. */
export function GoogleWritePermissions({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["googleWriteAccess", projectId];
  const access = useQuery({
    queryKey,
    queryFn: () => getGoogleWriteAccess({ data: { projectId } }),
  });
  const forget = useMutation({
    mutationFn: (kind: GoogleWriteKind) =>
      forgetGoogleWriteGrant({ data: { projectId, kind } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({
        queryKey: ["sitemapSubmitState", projectId],
      });
    },
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });
  const data = access.data;
  if (!data?.connected || !data.canManage) return null;
  const given = (["sitemap", "indexing"] as const).filter(
    (kind) => data.granted[kind],
  );
  if (given.length === 0) return null;
  return (
    <CardShell
      title="Google permissions"
      meta={`What ${PRODUCT_NAME} may send to Google for this project, beyond reading Search Console.`}
    >
      <ul className="flex flex-col">
        {given.map((kind) => (
          <li
            key={kind}
            className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-2.5 first:border-t-0"
          >
            <span>{LABELS[kind]}</span>
            <Button
              variant="outline"
              size="sm"
              pending={forget.isPending && forget.variables === kind}
              onClick={() => forget.mutate(kind)}
            >
              Take back
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Taking a permission back stops {PRODUCT_NAME} from using it right away.
        Google keeps listing it on your Google account until you remove{" "}
        {PRODUCT_NAME} there or disconnect Search Console.
      </p>
    </CardShell>
  );
}
