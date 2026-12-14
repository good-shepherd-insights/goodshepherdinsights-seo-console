import { useChat } from "@ai-sdk/react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { DefaultChatTransport, isToolUIPart, type UIMessage } from "ai";
import { useEffect, useMemo, useRef } from "react";
import { findLast } from "remeda";
import { toast } from "sonner";
import {
  reportsQueryKey,
  reportTemplatesQueryKey,
} from "@/client/features/reports/shared";
import { invalidateSamSessions } from "@/client/features/sam/samQueries";

/** SAM's tools that change the Reports or Templates tables. */
const REPORT_WRITES = new Set([
  "app_save_report",
  "app_save_site_audit_report",
  "app_build_action_plan",
  "app_delete_report",
  "app_set_report_sharing",
  "app_save_report_template",
  "app_make_block_report",
  "app_delete_report_template",
]);

async function fetchHistory(sessionId: string): Promise<UIMessage[]> {
  const response = await fetch(`/api/sam/chat/${sessionId}/history`);
  if (!response.ok) throw new Error("Couldn't load this chat.");
  // SAM returns AI SDK v6 messages (toAISdkMessages).
  return response.json();
}

const post = (sessionId: string, action: string, body: object) =>
  fetch(`/api/sam/chat/${sessionId}/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);

/** What the app sends for the newest message: its text, or a go-ahead. */
function sendBody(message: UIMessage | undefined) {
  if (message?.role === "assistant") {
    const part = findLast(
      message.parts,
      (p) => isToolUIPart(p) && p.state === "approval-responded",
    );
    if (part && isToolUIPart(part) && part.approval) {
      return {
        messageId: message.id,
        approval: { id: part.approval.id, approved: part.approval.approved },
      };
    }
  }
  const text = (message?.parts ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("\n");
  return { text };
}

// Mastra holds a step's other calls unfinished while one awaits approval, so the
// AI SDK's lastAssistantMessageIsCompleteWithApprovalResponses never fires.
function answeredAllApprovals({ messages }: { messages: UIMessage[] }) {
  const last = messages.at(-1);
  if (last?.role !== "assistant") return false;
  const states = last.parts.flatMap((p) => (isToolUIPart(p) ? [p.state] : []));
  return (
    states.includes("approval-responded") &&
    !states.includes("approval-requested")
  );
}

/** One SAM chat: the full chat page and the side panel both run on this. */
export function useSamChat(projectId: string, sessionId: string) {
  const queryClient = useQueryClient();
  // The conversation lives in SAM (Mastra memory); the app proxies every call.
  // Each useSamChat starts from this cached copy, and it never refetches.
  const history = useSuspenseQuery({
    queryKey: ["samHistory", sessionId],
    queryFn: () => fetchHistory(sessionId),
    staleTime: Infinity,
  });
  // The run the app started for the latest send; stop aborts it.
  const runIdRef = useRef<string | null>(null);
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `/api/sam/chat/${sessionId}/send`,
        prepareSendMessagesRequest: ({ messages }) => ({
          body: sendBody(messages.at(-1)),
        }),
        fetch: async (input, init) => {
          const response = await fetch(input, init);
          runIdRef.current = response.headers.get("x-sam-run-id");
          return response;
        },
        prepareReconnectToStreamRequest: () => ({
          api: `/api/sam/chat/${sessionId}/stream`,
        }),
      }),
    [sessionId],
  );
  // SAM streams dense tool-input deltas; throttle so the transcript doesn't
  // re-render per delta.
  const chat = useChat({
    id: sessionId,
    messages: history.data,
    transport,
    // A run paused for a go-ahead never ends, and Mastra's rejoin waits on it
    // forever; the history already holds everything it would replay.
    resume: !history.data
      .at(-1)
      ?.parts.some((p) => isToolUIPart(p) && p.state === "approval-requested"),
    experimental_throttle: 50,
    // A go-ahead or no on a paused tool call continues the reply.
    sendAutomaticallyWhen: answeredAllApprovals,
  });
  const { setMessages, status, stop } = chat;
  const isBusy = status === "submitted" || status === "streaming";

  // Stopping the reader alone leaves SAM running; abort the run itself too.
  const stopRun = () => {
    void stop();
    if (runIdRef.current) {
      void post(sessionId, "abort", { runId: runIdRef.current });
    }
  };

  // Show SAM's saved copy, whose message ids undo and edit act on.
  const syncFromServer = async () => {
    try {
      setMessages(await fetchHistory(sessionId));
    } catch {
      // The reply on screen stays; undo and edit need SAM's saved copy.
      toast.error("Couldn't refresh this chat. Reload to undo or edit.");
    }
  };

  // Delete `messageId` and everything after it, stopping any reply first.
  const rewindTo = async (messageId: string) => {
    if (isBusy) stopRun();
    const response = await post(sessionId, "rewind", { messageId });
    if (!response?.ok) {
      toast.error("Couldn't change the conversation. Try again.");
      return false;
    }
    await syncFromServer();
    return true;
  };

  // A report or template SAM saved shows in its table at once. Calls already
  // in the history when the chat opened were seen before.
  const seenCallsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const finished = chat.messages.flatMap((message) =>
      message.parts.flatMap((part) =>
        isToolUIPart(part) && part.state === "output-available"
          ? [{ id: part.toolCallId, tool: part.type.replace(/^tool-/, "") }]
          : [],
      ),
    );
    if (!seenCallsRef.current) {
      seenCallsRef.current = new Set(finished.map((call) => call.id));
      return;
    }
    const seen = seenCallsRef.current;
    for (const call of finished) {
      if (seen.has(call.id)) continue;
      seen.add(call.id);
      if (REPORT_WRITES.has(call.tool)) {
        // Reports list templates by name, so both refresh either way.
        void queryClient.invalidateQueries({
          queryKey: reportsQueryKey(projectId),
        });
        void queryClient.invalidateQueries({
          queryKey: reportTemplatesQueryKey(projectId),
        });
      }
    }
  }, [chat.messages, projectId, queryClient]);

  // When a reply settles: pick up the chat's new title, and SAM's message ids.
  const wasBusyRef = useRef(false);
  useEffect(() => {
    if (isBusy) {
      wasBusyRef.current = true;
      return;
    }
    if (wasBusyRef.current) {
      wasBusyRef.current = false;
      void invalidateSamSessions(projectId);
      if (status !== "error") void syncFromServer();
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs on busy -> idle only
  }, [isBusy, projectId]);

  // Before another view opens this chat (a card's analysis continued in the
  // side panel): the cached history is the one fetched when the chat began,
  // often empty, so hand over what's on screen instead. A reply still running
  // is left out; the other view rejoins its stream (resume) and gets it whole.
  const shareHistory = () => {
    const messages = chat.messages;
    queryClient.setQueryData<UIMessage[]>(
      ["samHistory", sessionId],
      isBusy && messages.at(-1)?.role === "assistant"
        ? messages.slice(0, -1)
        : messages,
    );
  };

  return { ...chat, isBusy, stopRun, rewindTo, shareHistory };
}
