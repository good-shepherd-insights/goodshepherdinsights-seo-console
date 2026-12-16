import { useId, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/client/components/ui/alert-dialog";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { PRODUCT_NAME } from "@/shared/branding";

/**
 * The confirm popup before anything is sent to Google. Render it only while
 * open: the box starts unticked every time, and Send to Google stays off
 * until it is ticked. `onSend` receives nothing to forge: the server refuses
 * a send without `attested: true` and the current attestation version.
 */
export function AttestationDialog({
  title,
  warning,
  attestation,
  pending,
  onSend,
  onClose,
  children,
}: {
  title: string;
  warning: string;
  attestation: string;
  pending: boolean;
  onSend: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const [agreed, setAgreed] = useState(false);
  const boxId = useId();
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
        </AlertDialogHeader>
        <div className="flex flex-col gap-3 text-sm">{children}</div>
        <div className="flex flex-col gap-2.5 rounded-lg border border-destructive/60 p-3 text-sm">
          <p>
            <strong className="font-semibold">
              Please read before you send.
            </strong>{" "}
            {warning}
          </p>
          <label
            htmlFor={boxId}
            className="flex cursor-pointer items-start gap-2.5"
          >
            <Checkbox
              id={boxId}
              checked={agreed}
              onCheckedChange={setAgreed}
              aria-required="true"
              className="mt-0.5"
            />
            <span>{attestation}</span>
          </label>
          {agreed ? null : (
            <p
              aria-live="polite"
              className="text-xs text-amber-700 dark:text-warning"
            >
              Tick the box to turn on Send to Google.
            </p>
          )}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button disabled={!agreed} pending={pending} onClick={onSend}>
            Send to Google
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The two "will / won't" lists of a permission request. */
export function WillWont({ will, wont }: { will: string[]; wont: string[] }) {
  return (
    <div className="grid gap-3.5 sm:grid-cols-2">
      {[
        { title: "will", items: will, Icon: Check, tone: "text-success" },
        { title: "won't", items: wont, Icon: X, tone: "text-muted-foreground" },
      ].map(({ title, items, Icon, tone }) => (
        <div
          key={title}
          className="min-w-0 rounded-lg border border-border p-3.5"
        >
          <h3 className="mb-2 font-medium">{`${PRODUCT_NAME} ${title}`}</h3>
          <ul className="flex flex-col gap-2 text-sm text-foreground/80">
            {items.map((item) => (
              <li key={item} className="flex gap-2.5">
                <Icon
                  aria-hidden
                  className={`mt-0.5 size-4 shrink-0 ${tone}`}
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
