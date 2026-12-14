import { toast } from "sonner";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import { SUBSCRIBE_ROUTE } from "@/shared/billing";

/** An error toast; a Free plan limit also offers the upgrade. */
export function showErrorToast(error: unknown, message?: string) {
  const text = message ?? getStandardErrorMessage(error);
  if (getErrorCode(error) === "PLAN_LIMIT_REACHED")
    toast.error(getStandardErrorMessage(error), {
      action: {
        label: "Upgrade",
        onClick: () =>
          window.location.assign(`${SUBSCRIBE_ROUTE}?upgrade=true`),
      },
    });
  else toast.error(text);
}
