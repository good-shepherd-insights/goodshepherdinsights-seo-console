import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { startGoogleWriteGrant } from "@/serverFunctions/googleWrites";
import type { GoogleWriteKind } from "@/shared/gsc";

/** "Dec 14, 3:05 PM", in the viewer's time zone. */
export function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Sends the user to Google's permission screen for one more permission on
 * the Search Console connection, and back to this page afterwards.
 */
export function useWriteGrant(projectId: string, kind: GoogleWriteKind) {
  return useMutation({
    mutationFn: () =>
      startGoogleWriteGrant({
        data: { projectId, kind, callbackURL: window.location.href },
      }),
    onSuccess: (result) => {
      if (result.status === "redirect") {
        window.location.href = result.url;
        return;
      }
      toast.error(
        result.status === "not_connector"
          ? `Only ${result.connectedByEmail ?? "the person who connected Search Console"} can give this permission, because Search Console is connected with their Google account.`
          : result.status === "unavailable"
            ? "Sending to Google isn't available with this sign-in setup."
            : "Connect Search Console first.",
      );
    },
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });
}
