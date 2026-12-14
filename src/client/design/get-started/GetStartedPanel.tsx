import { Link } from "@tanstack/react-router";
import { Button } from "@/client/components/ui/button";
import { SETUP_STEPS } from "./setupSteps";
import { SetupBar } from "./SetupBar";
import { useSetupProgress } from "./useSetupProgress";

/** The dashboard's setup panel. Gone once every step is done or skipped. */
export function GetStartedPanel({ projectId }: { projectId: string }) {
  const { loaded, setup, cardsReady, nextOpen } = useSetupProgress(projectId);
  if (!loaded || !setup || !nextOpen) return null;
  return (
    <section
      aria-labelledby="get-started-title"
      className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-xl border bg-card p-5"
    >
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2.5">
        <h2 id="get-started-title" className="text-xl font-medium">
          Finish setting up your dashboard
        </h2>
        <p className="text-foreground/80">
          {cardsReady} of {SETUP_STEPS.length} cards are ready. Next,{" "}
          {nextOpen.nudge}
        </p>
        <SetupBar ready={setup.ready} skipped={setup.skipped} />
      </div>
      <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          className="h-12 px-5.5 text-base font-semibold"
          nativeButton={false}
          render={
            <Link to="/p/$projectId/get-started" params={{ projectId }} />
          }
        >
          Continue setup
        </Button>
        <Link
          to="/p/$projectId/get-started"
          params={{ projectId }}
          className="py-3 text-sm underline-offset-4 hover:underline"
        >
          See all {SETUP_STEPS.length} steps
        </Link>
      </div>
    </section>
  );
}
