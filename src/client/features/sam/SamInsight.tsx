/* eslint-disable max-lines -- Analyze with SAM: its button, menu and in-card analysis stay together */
import { useMutation } from "@tanstack/react-query";
import {
  CatchBoundary,
  Link,
  useLocation,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { samCardQuestions } from "@/client/features/sam/samCardQuestions";
import { invalidateSamSessions } from "@/client/features/sam/samQueries";
import { useSamPanel } from "@/client/features/sam/SamPanel";
import { useSamChat } from "@/client/features/sam/useSamChat";
import {
  SAM_CARD_PARAM,
  SAM_QUESTION_PARAM,
  SAM_START_PARAM,
} from "@/client/features/sam/samReturn";
import { AnalysisCard, ApprovalAsk } from "@/client/components/chat/SamParts";
import { ErrorState } from "@/client/components/ErrorState";
import { Markdown } from "@/client/components/Markdown";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/client/components/ui/popover";
import { Separator } from "@/client/components/ui/separator";
import { Spinner } from "@/client/components/ui/spinner";
import { BILLING_ROUTE } from "@/shared/billing";

// Stripe's return is a full page load: one card takes it, once.
let returnTaken = false;

/**
 * "Analyze with SAM" on a card or section: the button, and SAM's analysis,
 * which opens inside that card or section. Nothing outside a project.
 */
export function useAnalyzeWithSam(card: string) {
  const { projectId } = useParams({ strict: false });
  // What SAM was asked about: the section, or something picked in it.
  const [asked, setAsked] = useState<string | null>(null);
  // The question picked or typed in the menu, if any.
  const [question, setQuestion] = useState<string | null>(null);
  const panel = useSamPanel();
  const open = asked !== null;
  // Without the add-on, asking shows what SAM does instead; buying it there
  // comes back to this card and answers the same question.
  const ask = (subject: string | null, nextQuestion: string | null = null) => {
    if (subject && panel?.hasSam === false)
      return panel.showPitch(card, nextQuestion);
    setQuestion(nextQuestion);
    setAsked(subject);
  };

  // Back from buying SAM (or not) for this card: show it, and after a
  // purchase start its analysis. Skips the add-on check: just after buying,
  // the billing account can lag Stripe by a few seconds.
  const router = useRouter();
  const returnSearch = useLocation({ select: (l) => l.searchStr });
  useEffect(() => {
    if (!projectId || returnTaken) return;
    const params = new URLSearchParams(returnSearch);
    if (params.get(SAM_CARD_PARAM) !== card) return;
    returnTaken = true;
    const url = new URL(router.history.location.href, window.location.origin);
    // `bought` stays for PurchaseDone, which says SAM is on and clears it.
    for (const key of [SAM_CARD_PARAM, SAM_START_PARAM, SAM_QUESTION_PARAM]) {
      url.searchParams.delete(key);
    }
    router.history.replace(url.pathname + url.search + url.hash);
    if (params.has(SAM_START_PARAM)) {
      setQuestion(params.get(SAM_QUESTION_PARAM));
      setAsked(card);
    }
    requestAnimationFrame(() =>
      document
        .querySelector(`[data-sam-card="${CSS.escape(card)}"]`)
        ?.scrollIntoView({ block: "center" }),
    );
  }, [returnSearch, card, projectId, router]);

  if (!projectId)
    return {
      button: null,
      insight: null,
      ask: (_subject: string, _question?: string) => {},
    };
  return {
    // Everyone chooses what SAM looks at first; without the add-on, Ask
    // shows the pitch. Outside the app shell there is only the button.
    button: panel ? (
      <AnalyzeMenu card={card} onAsk={(text) => ask(card, text)} />
    ) : (
      <Button
        variant="link"
        size="sm"
        className="px-0"
        data-sam-card={card}
        aria-expanded={open}
        aria-label={`Analyze ${card} with SAM`}
        onClick={() => ask(open ? null : card)}
      >
        Analyze with SAM
      </Button>
    ),
    insight: asked ? (
      <SamInsight
        key={`${asked}\n${question ?? ""}`}
        projectId={projectId}
        card={asked}
        question={question}
        onClose={() => setAsked(null)}
      />
    ) : null,
    /** Opens SAM on `subject`, asking `nextQuestion` when given. */
    ask: (subject: string, nextQuestion?: string) =>
      ask(subject, nextQuestion ?? null),
  };
}

/** The subscriber's Analyze with SAM: common questions, or their own. */
function AnalyzeMenu({
  card,
  onAsk,
}: {
  card: string;
  onAsk: (question: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [text, setText] = useState("");
  const pick = (question: string) => {
    setMenuOpen(false);
    setText("");
    onAsk(question);
  };
  return (
    <Popover open={menuOpen} onOpenChange={setMenuOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="link"
            size="sm"
            className="px-0"
            data-sam-card={card}
            aria-label={`Analyze ${card} with SAM`}
          />
        }
      >
        Analyze with SAM
        <ChevronDown aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={`Analyze ${card} with SAM`}
        className="w-[372px] max-w-[calc(100vw-2rem)] gap-0 p-1.5"
      >
        <p className="px-2.5 pt-2 pb-1 text-[13px] text-muted-foreground">
          What should SAM look at?
        </p>
        {samCardQuestions(card).map((item) => (
          <button
            key={item.text}
            type="button"
            className="flex min-h-11 w-full cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={() => pick(item.text)}
          >
            <ArrowRight
              aria-hidden="true"
              className="mt-0.5 size-4 flex-none text-primary"
            />
            <span className="min-w-0 flex-1">
              {item.text}
              <small className="block text-[13px] text-muted-foreground">
                {item.detail}
              </small>
            </span>
          </button>
        ))}
        <Separator className="my-1.5" />
        <form
          className="flex gap-1.5 p-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) pick(text.trim());
          }}
        >
          <Input
            aria-label={`Ask SAM about ${card}`}
            placeholder="Ask SAM about this card…"
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="h-11 flex-1"
          />
          <Button type="submit" className="h-11" disabled={!text.trim()}>
            Ask
          </Button>
        </form>
        <p className="px-2.5 py-1.5 text-[13px] text-muted-foreground">
          SAM reads this card’s latest results and your business profile.
        </p>
      </PopoverContent>
    </Popover>
  );
}

function SamInsight({
  projectId,
  card,
  question,
  onClose,
}: {
  projectId: string;
  card: string;
  question: string | null;
  onClose: () => void;
}) {
  // The page it sits on, from the address: /p/<id>/search-performance → search-performance.
  const location = useLocation();
  const panel = useSamPanel();
  const page = location.pathname.split("/").slice(3).join("/") || "dashboard";
  // What's on screen depends on the page's settings (keyword, audit, tab).
  const settings = location.searchStr
    ? ` Page settings: ${location.searchStr}`
    : "";
  const create = useMutation({
    // Imported on click: every card renders this, and a static import would
    // pull the server function's middleware into each of them (and tests).
    mutationFn: async () => {
      const { createSamSession } = await import("@/serverFunctions/sam");
      return createSamSession({ data: { projectId } });
    },
    onSuccess: () => invalidateSamSessions(projectId),
  });
  // Retrying starts a new chat: a fresh query, and the boundary's reset key.
  const failed = (
    <ErrorState
      variant="inline"
      message="SAM couldn’t start."
      onRetry={() => create.mutate()}
    />
  );
  // Set by the running analysis: hands its messages to the side chat.
  const shareHistory = useRef<(() => void) | null>(null);
  // A ref: dev mode runs effects twice.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    create.mutate();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- one chat per opening
  }, []);

  return (
    <section
      aria-label={`SAM analysis of ${card}`}
      className="my-1 flex w-full flex-col gap-4 rounded-xl border border-border bg-background px-5 pt-3 pb-5 text-sm shadow-[inset_0_1px_3px_rgba(0,0,0,0.35)]"
    >
      <div className="flex items-center gap-2 border-b border-muted pb-3">
        <span className="text-[13px] font-semibold tracking-[0.04em] text-primary">
          SAM
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {card}
        </span>
        <span className="inline-flex items-center gap-4">
          {panel && create.data ? (
            <button
              type="button"
              className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-sm font-medium whitespace-nowrap text-primary"
              onClick={() => {
                shareHistory.current?.();
                panel.openSam(create.data.id);
              }}
            >
              Continue in chat
            </button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            className="-my-2.5 -mr-3 size-11 text-muted-foreground"
            aria-label="Close SAM analysis"
            title="Close"
            onClick={onClose}
          >
            <X />
          </Button>
        </span>
      </div>
      {question ? (
        <p className="-mt-3 mb-0 pt-1 text-sm text-muted-foreground">
          You asked: {question}
        </p>
      ) : null}
      {create.isError ? (
        failed
      ) : create.data ? (
        // A failed chat load stays in this card instead of breaking the page.
        <CatchBoundary
          getResetKey={() => create.data?.id}
          errorComponent={() => failed}
        >
          <Suspense fallback={<Reading card={card} />}>
            <InsightRun
              projectId={projectId}
              sessionId={create.data.id}
              ask={`Analyze the "${card}" section on the ${page} page.${question ? ` The user asks: ${question}` : ""}${settings}`}
              card={card}
              shareHistory={shareHistory}
            />
          </Suspense>
        </CatchBoundary>
      ) : (
        <Reading card={card} />
      )}
    </section>
  );
}

function Reading({ card, onStop }: { card: string; onStop?: () => void }) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 text-muted-foreground"
    >
      <Spinner /> Reading {card}…
      {onStop ? (
        <Button variant="outline" size="sm" onClick={onStop}>
          Stop
        </Button>
      ) : null}
    </div>
  );
}

function InsightRun({
  projectId,
  sessionId,
  ask,
  card,
  shareHistory,
}: {
  projectId: string;
  sessionId: string;
  ask: string;
  card: string;
  shareHistory: { current: (() => void) | null };
}) {
  const chat = useSamChat(projectId, sessionId);
  const {
    messages,
    sendMessage,
    status,
    error,
    isBusy,
    stopRun,
    addToolApprovalResponse,
  } = chat;
  // Continue in chat opens this chat in the side panel; it starts from this.
  useEffect(() => {
    shareHistory.current = chat.shareHistory;
  });

  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void sendMessage({ text: ask });
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- asks once
  }, []);

  // Only SAM's side shows: the analysis, any go-ahead it needs, or its words.
  const parts = messages
    .filter((message) => message.role === "assistant")
    .flatMap((message) => message.parts);
  const shown = parts.filter(
    (part) =>
      part.type === "tool-show_analysis" ||
      ("state" in part && part.state === "approval-requested") ||
      (part.type === "text" && part.text.trim()),
  );
  const noCredits = error?.message.includes("Payment Required");
  // SAM can end a run without a word (it stops when usage can't be billed).
  const [ran, setRan] = useState(false);
  useEffect(() => {
    if (isBusy) setRan(true);
  }, [isBusy]);
  const endedEmpty = ran && !isBusy && status !== "error" && shown.length === 0;

  return (
    <div aria-live="polite" className="flex flex-col gap-4">
      {shown.map((part, index) =>
        part.type === "tool-show_analysis" ? (
          <AnalysisCard
            key={index}
            part={part}
            live={isBusy}
            onAsk={(text) => void sendMessage({ text })}
            inline
          />
        ) : part.type === "text" ? (
          <Markdown key={index}>{part.text}</Markdown>
        ) : (
          <ApprovalAsk
            key={index}
            part={part}
            onApproval={(id, approved) =>
              void addToolApprovalResponse({ id, approved })
            }
          />
        ),
      )}
      {isBusy ? <Reading card={card} onStop={stopRun} /> : null}
      {endedEmpty ? (
        <ErrorState
          variant="inline"
          message="SAM stopped before it finished. Check your credits, then try again."
          onRetry={() => void sendMessage({ text: ask })}
        />
      ) : null}
      {status === "error" ? (
        noCredits ? (
          <div role="alert" className="space-y-2">
            <p className="font-medium">You’re out of credits</p>
            <p className="text-muted-foreground">
              Each analysis uses credits. Buy more to keep going.
            </p>
            <Button
              size="sm"
              nativeButton={false}
              render={<Link to={BILLING_ROUTE} />}
            >
              Buy credits
            </Button>
          </div>
        ) : (
          <ErrorState
            variant="inline"
            message="SAM couldn’t finish this analysis. Nothing was changed. Try again in a moment."
          />
        )
      ) : null}
    </div>
  );
}
