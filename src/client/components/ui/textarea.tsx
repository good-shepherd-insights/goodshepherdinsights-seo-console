import * as React from "react";
import { cn } from "cn";

function Textarea({
  className,
  ref,
  onInput,
  ...props
}: React.ComponentProps<"textarea">) {
  const own = React.useRef<HTMLTextAreaElement>(null);
  React.useImperativeHandle<
    HTMLTextAreaElement | null,
    HTMLTextAreaElement | null
  >(ref, () => own.current);

  // field-sizing-content grows the box with its text, but some browsers lack
  // it: there the box stays its starting height and wrapped lines scroll out
  // of view. Size it from the content instead (max-h still caps it).
  const fit = () => {
    const el = own.current;
    if (
      !el ||
      CSS.supports("field-sizing", "content") ||
      el.classList.contains("field-sizing-fixed")
    )
      return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  };
  React.useLayoutEffect(fit, [props.value]);

  return (
    <textarea
      ref={own}
      onInput={(event) => {
        fit();
        onInput?.(event);
      }}
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-background px-3 py-2 text-base text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
