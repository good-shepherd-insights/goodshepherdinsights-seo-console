import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { CatchBoundary } from "@tanstack/react-router";
import { useEffect } from "react";
import { findLast } from "remeda";
import { ChatComposer } from "@/client/features/sam/ChatComposer";
import { useSamChat } from "@/client/features/sam/useSamChat";
import { captureClientEvent } from "@/client/lib/posthog";
import { ErrorState } from "@/client/components/ErrorState";
import { StatusScreen } from "@/client/components/StatusScreen";
import { Button } from "@/client/components/ui/button";
import {
  ChatMessage,
  messageHasVisibleContent,
} from "@/client/components/chat/ChatMessage";
import { useStickToBottom } from "@/client/components/chat/useStickToBottom";

const SUGGESTIONS = [
  "What keywords should I focus on next?",
  "Who are my top SERP competitors?",
  "How is my Search Console traffic trending?",
  "Find quick-win keywords I already rank for",
];

type ConversationProps = { projectId: string; sessionId: string };

/** The chat; a failed history load stays inside it instead of breaking the page. */
export function SamConversation(props: ConversationProps) {
  const queryError = useQueryErrorResetBoundary();
  return (
    <CatchBoundary
      getResetKey={() => props.sessionId}
      errorComponent={({ reset }) => (
        <StatusScreen>
          <ErrorState
            variant="inline"
            message="Couldn’t load this chat."
            onRetry={() => {
              // Lets the failed history query fetch again on remount.
              queryError.reset();
              reset();
            }}
          />
        </StatusScreen>
      )}
    >
      <Conversation {...props} />
    </CatchBoundary>
  );
}

function Conversation({ projectId, sessionId }: ConversationProps) {
  const {
    messages,
    sendMessage,
    status,
    error,
    isBusy,
    stopRun,
    rewindTo,
    addToolApprovalResponse,
  } = useSamChat(projectId, sessionId);
  const { scrollRef, onScroll, pinToBottom } = useStickToBottom(
    messages,
    status,
  );
  const sendText = (
    text: string,
    source: "composer" | "suggestion" | "edit" | "retry" = "composer",
  ) => {
    pinToBottom();
    captureClientEvent("sam:message_send", {
      session_id: sessionId,
      project_id: projectId,
      source,
      chars: text.length,
    });
    void sendMessage({ text });
  };

  useEffect(() => {
    if (status !== "error") return;
    captureClientEvent("sam:client_error", {
      session_id: sessionId,
      project_id: projectId,
      kind: "turn",
    });
  }, [status, sessionId, projectId]);

  const undoFrom = (messageId: string) => void rewindTo(messageId);
  const editAndResend = async (
    messageId: string,
    newText: string,
    source: "edit" | "retry" = "edit",
  ) => {
    if (await rewindTo(messageId)) sendText(newText, source);
  };
  const lastUserMessage = findLast(messages, (m) => m.role === "user");
  const retryLast = () => {
    if (!lastUserMessage) return;
    const text = lastUserMessage.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n");
    void editAndResend(lastUserMessage.id, text, "retry");
  };

  const lastMessage = messages[messages.length - 1];
  const showTyping =
    isBusy &&
    (lastMessage?.role !== "assistant" ||
      !messageHasVisibleContent(lastMessage));
  const showSuggestions = messages.length === 0 && !isBusy;

  return (
    <div className="relative flex min-w-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto px-5 py-6"
      >
        <div className="mx-auto max-w-2xl space-y-6">
          {messages.length === 0 ? (
            <div className="space-y-2 text-sm text-foreground/80">
              <p>
                Hey, I’m SAM — your in-app SEO agent. I can research keywords,
                size up competitors, read your SERPs, backlinks, rank tracking
                and Search Console, and turn it into next steps for this
                project.
              </p>
              <p>Ask me anything, or start with one of these:</p>
            </div>
          ) : null}

          {messages.map((message, index) => (
            <ChatMessage
              key={message.id}
              message={message}
              streaming={
                isBusy &&
                index === messages.length - 1 &&
                message.role === "assistant"
              }
              onUndo={
                // Allowed even mid-turn: rewind stops the reply first, so undo
                // doubles as "stop and take it back".
                message.role === "user" ? () => undoFrom(message.id) : undefined
              }
              onEdit={
                message.role === "user"
                  ? (newText) => void editAndResend(message.id, newText)
                  : undefined
              }
              onAsk={(text) => sendText(text, "suggestion")}
              onApproval={(id, approved) =>
                void addToolApprovalResponse({ id, approved })
              }
            />
          ))}

          {showTyping ? (
            <div className="flex items-center gap-2 pt-1 text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
                <span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
                <span className="size-1.5 animate-bounce rounded-full bg-current" />
              </span>
            </div>
          ) : null}

          {status === "error" ? (
            <ErrorState
              variant="inline"
              message={
                error?.message.includes("Payment Required")
                  ? "You're out of SAM credits."
                  : "SAM stopped before finishing this reply."
              }
              onRetry={lastUserMessage ? retryLast : undefined}
              isRetrying={isBusy}
            />
          ) : null}

          {showSuggestions ? (
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((question) => (
                <Button
                  key={question}
                  variant="outline"
                  size="sm"
                  className="rounded-full text-xs text-muted-foreground"
                  onClick={() => sendText(question, "suggestion")}
                >
                  {question}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex-shrink-0 border-t border-border px-5 py-3">
        <div className="mx-auto w-full max-w-2xl">
          <ChatComposer busy={isBusy} onSend={sendText} onStop={stopRun} />
        </div>
      </div>
    </div>
  );
}
