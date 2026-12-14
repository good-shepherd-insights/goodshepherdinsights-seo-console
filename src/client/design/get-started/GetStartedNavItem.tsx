import { Link } from "@tanstack/react-router";
import { useSetupProgress } from "./useSetupProgress";

/** "Get started" with its "N left" count, first in the menu. Gone once every step is done or skipped. */
export function GetStartedNavItem({
  projectId,
  className,
  activeClassName,
  onClick,
}: {
  projectId: string;
  className: string;
  activeClassName: string;
  onClick?: () => void;
}) {
  const { loaded, openCount } = useSetupProgress(projectId);
  if (!loaded || openCount === 0) return null;
  return (
    <Link
      to="/p/$projectId/get-started"
      params={{ projectId }}
      className={className}
      activeProps={{ className: activeClassName }}
      onClick={onClick}
    >
      Get started
      <span className="rounded-full bg-muted px-[7px] py-px text-[13px] text-foreground/80 tabular-nums">
        {openCount} left
      </span>
    </Link>
  );
}
