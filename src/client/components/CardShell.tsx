import type { ReactNode } from "react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/client/components/ui/card";
import { useAnalyzeWithSam } from "@/client/features/sam/SamInsight";

/**
 * Card with a header row above its body: dashboard and connection cards.
 * It fills its grid cell, and the body grows so content marked `mt-auto`
 * (such as action rows) sits at the bottom of equal-height cards.
 */
export function CardShell({
  title,
  icon,
  titleInfo,
  action,
  meta,
  sam,
  children,
}: {
  title: string;
  icon?: ReactNode;
  titleInfo?: ReactNode;
  action?: ReactNode;
  /** One line under the title: what the data is for, and when it was saved. */
  meta?: ReactNode;
  /** Offers "Analyze with SAM" for this card, under this name. */
  sam?: string;
  children: ReactNode;
}) {
  // A card without `sam` still calls the hook and simply shows neither part.
  const analyze = useAnalyzeWithSam(sam ?? "");
  return (
    <Card size="lg" className="h-full">
      <CardHeader>
        <CardTitle className="flex min-h-8 min-w-[min(100%,10rem)] flex-wrap items-center gap-x-2 gap-y-1">
          {icon ? <span className="shrink-0">{icon}</span> : null}
          <h2 className="leading-tight">{title}</h2>
          {titleInfo}
        </CardTitle>
        {meta ? (
          <CardDescription className="min-w-0 truncate">{meta}</CardDescription>
        ) : null}
        {action || (sam && analyze.button) ? (
          <CardAction className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 self-center">
            {sam ? analyze.button : null}
            {action}
          </CardAction>
        ) : null}
      </CardHeader>
      {sam && analyze.insight ? (
        <div className="px-(--card-spacing)">{analyze.insight}</div>
      ) : null}
      <CardContent className="flex flex-1 flex-col">{children}</CardContent>
    </Card>
  );
}
