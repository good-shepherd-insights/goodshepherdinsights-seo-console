import { useQuery } from "@tanstack/react-query";
import type { ComponentType, SVGProps } from "react";
import { projectContextQueryKey } from "@/client/features/projects/project-context/shared";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import {
  SamAnalyzeIcon,
  SamBusinessIcon,
  SamConversationIcon,
  SamWorkIcon,
} from "@/client/features/sam/SamIcons";
import { getProjectContext } from "@/serverFunctions/projectContext";

// What the SAM add-on pitch and the "SAM is on" dialog both say: the public
// records behind SAM's answers and what SAM does.

export const SAM_RECORDS_HEADLINE = "8.2 million Maryland public records";

/** The record sets, largest first; `share` is each one's width in the bar. */
export const SAM_RECORDS = [
  { label: "Property", count: "2.4M", share: 29.71 },
  { label: "311 requests", count: "2.4M", share: 29.71 },
  { label: "Permits", count: "1.86M", share: 23.03 },
  { label: "Crime", count: "1M+", share: 12.38 },
  { label: "Crashes", count: "275K+", share: 3.4 },
  { label: "Business locations", count: "142K", share: 1.76 },
];

const FEATURES: {
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  text: string;
}[] = [
  {
    Icon: SamBusinessIcon,
    title: "Knows your business",
    text: "SAM uses your business details, goals and competitors, so its advice fits your site.",
  },
  {
    Icon: SamAnalyzeIcon,
    title: "Analyze any card or page",
    text: "Rankings, backlinks, Search Console, site audits and keyword research, each explained in a few lines.",
  },
  {
    Icon: SamConversationIcon,
    title: "Ask follow-up questions",
    text: "Open SAM beside any page and keep the conversation going about the whole project.",
  },
  {
    Icon: SamWorkIcon,
    title: "Does the work, with your OK",
    text: "SAM can research keywords, check rankings and save keywords for you. It asks before anything that uses credits.",
  },
];

/** SAM's four features, two to a row. `compact` is the "SAM is on" spacing. */
export function SamFeatureGrid({ compact = false }: { compact?: boolean }) {
  return (
    <ul className="grid gap-x-7 sm:grid-cols-2">
      {FEATURES.map(({ Icon, title, text }) => (
        <li
          key={title}
          className={`flex items-start gap-3.5 border-t border-border ${compact ? "py-2.5" : "py-3"}`}
        >
          <span
            aria-hidden
            className="inline-flex size-9 flex-none items-center justify-center rounded-[10px] bg-secondary text-primary"
          >
            <Icon />
          </span>
          <div className="min-w-0">
            <p className="font-medium">{title}</p>
            <p className="mt-0.5 text-sm leading-normal text-muted-foreground">
              {text}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * The business and first competitor saved in the project's Context, for
 * SAM's pitch and welcome. Null for anything not saved (or still loading).
 */
export function useSamPersonalization(projectId: string | null | undefined) {
  const context = useQuery({
    queryKey: projectContextQueryKey(projectId ?? ""),
    queryFn: () => getProjectContext({ data: { projectId: projectId ?? "" } }),
    enabled: Boolean(projectId),
  });
  const projects = useQuery({
    ...projectsQueryOptions(),
    enabled: Boolean(projectId),
  });
  const project = projects.data?.find(({ id }) => id === projectId);
  const competitor = context.data?.competitors[0];
  return {
    business: context.data?.brandName?.trim() || project?.name.trim() || null,
    competitor: competitor
      ? competitor.name?.trim() || competitor.domain
      : null,
  };
}
