import type { ReactNode } from "react";
import { ChevronRight, Lightbulb, Search } from "lucide-react";

type SuggestedSearch = {
  key: string;
  label: string;
  /** A short note after the label, such as why it is suggested. */
  note?: string | null;
};

/** The className each suggestion's link gets: the whole tile runs it. */
const TILE_CLASS =
  "group flex min-w-0 items-center gap-3 rounded-lg border border-border px-3 py-2.5 transition-colors outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Searches to run next, under Recent searches on a search page. Each page
 * links a suggestion to its own route through `renderLink`.
 */
export function SuggestedSearches({
  items,
  renderLink,
  afterRecentSearches,
  children,
}: {
  items: SuggestedSearch[];
  renderLink: (
    item: SuggestedSearch,
    props: { className: string; children: ReactNode },
  ) => ReactNode;
  afterRecentSearches: boolean;
  /** Shown under the list: an error, or a way to get more. */
  children?: ReactNode;
}) {
  return (
    <section
      aria-label="Suggested searches"
      className={afterRecentSearches ? "space-y-2 pt-6" : "space-y-2 pt-2"}
    >
      <h2 className="flex items-center gap-2 text-sm text-muted-foreground">
        <Lightbulb className="size-4" aria-hidden />
        Suggested searches
      </h2>
      {items.length > 0 ? (
        // The same grid as Recent searches.
        <ul className="grid gap-2 md:grid-cols-2">
          {items.map((item) => (
            <li key={item.key}>
              {renderLink(item, {
                className: TILE_CLASS,
                children: (
                  <>
                    <Search
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 font-medium break-words">
                      {item.label}
                    </span>
                    {item.note ? (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {item.note}
                      </span>
                    ) : null}
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                      aria-hidden
                    />
                  </>
                ),
              })}
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </section>
  );
}
