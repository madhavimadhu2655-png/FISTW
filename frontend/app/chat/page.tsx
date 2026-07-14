"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { NavBar } from "@/components/NavBar";
import { CallOverlay } from "@/components/CallOverlay";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { getSocket } from "@/lib/socket";
import { useCall } from "@/hooks/useCall";

interface ConversationSummary {
  id: string;
  isGroup: boolean;
  name: string | null;
  participants: { id: string; username: string; displayName: string }[];
  lastMessage: { content: string; createdAt: string } | null;
}

interface Message {
  id: string;
  content: string;
  createdAt: string;
  senderId: string;
  conversationId: string;
  sender: { id: string; username: string; displayName: string };
}

export default function ChatPage() {
  const router = useRouter();
  const { hydrate, hydrated, accessToken, user } = useAuthStore();
  const call = useCall();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [newChatUsername, setNewChatUsername] = useState("");
  const [pendingUsernames, setPendingUsernames] = useState<string[]>([]);
  const [groupName, setGroupName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [replySuggestions, setReplySuggestions] = useState<string[]>([]);
  const [suggesting, setSuggesting] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    if (!accessToken) {
      router.replace("/login");
      return;
    }
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, accessToken]);

  // Wire up the socket once we have a token
  useEffect(() => {
    if (!accessToken) return;
    const socket = getSocket(accessToken);

    socket.on("message:new", (msg: Message) => {
      setMessages((prev) => (msg.conversationId === activeIdRef.current ? [...prev, msg] : prev));
      setConversations((prev) =>
        prev.map((c) =>
          c.id === msg.conversationId ? { ...c, lastMessage: { content: msg.content, createdAt: msg.createdAt } } : c
        )
      );
    });

    socket.on("typing:start", ({ conversationId }: { conversationId: string }) => {
      if (conversationId === activeIdRef.current) setTypingUser("Someone is typing…");
    });
    socket.on("typing:stop", ({ conversationId }: { conversationId: string }) => {
      if (conversationId === activeIdRef.current) setTypingUser(null);
    });

    return () => {
      socket.off("message:new");
      socket.off("typing:start");
      socket.off("typing:stop");
    };
  }, [accessToken]);

  // Keep a ref in sync so the socket handler always knows the active conversation
  const activeIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });

    const last = messages[messages.length - 1];
    if (last && last.sender.id !== user?.id) {
      setSuggesting(true);
      apiFetch("/api/ai/suggest-replies", {
        method: "POST",
        body: JSON.stringify({ lastMessage: last.content }),
      })
        .then((res) => (res.ok ? res.json() : { suggestions: [] }))
        .then((data) => setReplySuggestions(data.suggestions || []))
        .finally(() => setSuggesting(false));
    } else {
      setReplySuggestions([]);
    }
  }, [messages, user?.id]);

  async function loadConversations() {
    const res = await apiFetch("/api/chat/conversations");
    if (res.ok) {
      const data = await res.json();
      setConversations(data.conversations);
    }
  }

  async function openConversation(id: string) {
    setActiveId(id);
    setError(null);
    const res = await apiFetch(`/api/chat/conversations/${id}/messages`);
    if (res.ok) {
      const data = await res.json();
      setMessages(data.messages);
    }
    if (accessToken) getSocket(accessToken).emit("conversation:join", id);
  }

  function addPendingUsername(e: React.FormEvent) {
    e.preventDefault();
    const name = newChatUsername.trim();
    if (!name || pendingUsernames.includes(name)) return;
    setPendingUsernames((prev) => [...prev, name]);
    setNewChatUsername("");
  }

  function removePendingUsername(name: string) {
    setPendingUsernames((prev) => prev.filter((u) => u !== name));
  }

  async function startConversation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const usernames = newChatUsername.trim() ? [...pendingUsernames, newChatUsername.trim()] : pendingUsernames;
    if (usernames.length === 0) {
      setError("Add at least one username.");
      return;
    }

    const res = await apiFetch("/api/chat/conversations", {
      method: "POST",
      body: JSON.stringify({ usernames, groupName: groupName.trim() || undefined }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Couldn't start that conversation.");
      return;
    }
    setNewChatUsername("");
    setPendingUsernames([]);
    setGroupName("");
    await loadConversations();
    openConversation(data.conversationId);
  }

  function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !activeId || !accessToken) return;
    getSocket(accessToken).emit("message:send", { conversationId: activeId, content: draft.trim() });
    setDraft("");
    setReplySuggestions([]);
  }

  function handleTyping() {
    if (!activeId || !accessToken) return;
    const socket = getSocket(accessToken);
    socket.emit("typing:start", activeId);
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => socket.emit("typing:stop", activeId), 1500);
  }

  const activeConversation = conversations.find((c) => c.id === activeId);

  return (
    <div className="min-h-screen bg-ink-950">
      <NavBar />
      <CallOverlay
        call={call.snapshot}
        onAccept={call.acceptCall}
        onReject={call.rejectCall}
        onEnd={call.endCall}
        onToggleMute={call.toggleMute}
        onToggleCamera={call.toggleCamera}
      />
      <main className="max-w-4xl mx-auto px-5 py-6 grid grid-cols-1 md:grid-cols-[280px_1fr] gap-4">
        {/* Conversation list */}
        <aside className="rounded-xl bg-ink-800 border border-ink-700 p-3 flex flex-col gap-3 h-fit">
          <form onSubmit={startConversation} className="space-y-2">
            <div className="flex gap-2">
              <input
                value={newChatUsername}
                onChange={(e) => setNewChatUsername(e.target.value)}
                placeholder="Username"
                className="flex-1 min-w-0 rounded-lg bg-ink-900 border border-ink-700 px-3 py-1.5 text-sm text-white placeholder:text-mist-500 focus:border-signal-500 outline-none"
              />
              <button
                type="button"
                onClick={addPendingUsername}
                className="rounded-lg bg-ink-700 hover:bg-ink-600 text-mist-200 text-sm px-3 py-1.5 shrink-0"
              >
                Add
              </button>
            </div>

            {pendingUsernames.length > 0 && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {pendingUsernames.map((u) => (
                    <span
                      key={u}
                      className="flex items-center gap-1 text-xs bg-signal-500/20 text-signal-400 rounded-full px-2 py-1"
                    >
                      @{u}
                      <button type="button" onClick={() => removePendingUsername(u)} aria-label={`Remove ${u}`}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group name (optional)"
                  className="w-full rounded-lg bg-ink-900 border border-ink-700 px-3 py-1.5 text-sm text-white placeholder:text-mist-500 focus:border-signal-500 outline-none"
                />
              </>
            )}

            <button className="w-full rounded-lg bg-signal-500 hover:bg-signal-600 text-white text-sm px-3 py-1.5">
              {pendingUsernames.length > 0 ? "Start group chat" : "Start chat"}
            </button>
          </form>
          {error && <p className="text-xs text-red-400">{error}</p>}

          <ul className="space-y-1">
            {conversations.length === 0 && (
              <li className="text-xs text-mist-500 px-1 py-2">No conversations yet.</li>
            )}
            {conversations.map((c) => {
              const label = c.isGroup
                ? c.name || c.participants.map((p) => p.displayName).join(", ")
                : c.participants[0]?.displayName || "Unknown";
              return (
                <li key={c.id}>
                  <button
                    onClick={() => openConversation(c.id)}
                    className={`w-full text-left rounded-lg px-3 py-2 transition-colors ${
                      c.id === activeId ? "bg-signal-500/20" : "hover:bg-ink-700"
                    }`}
                  >
                    <p className="text-sm font-medium text-white truncate">
                      {c.isGroup && "# "}
                      {label}
                    </p>
                    <p className="text-xs text-mist-500 truncate">{c.lastMessage?.content || "No messages yet"}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Active thread */}
        <section className="rounded-xl bg-ink-800 border border-ink-700 flex flex-col h-[70vh]">
          {!activeConversation ? (
            <div className="m-auto text-mist-500 text-sm">Select or start a conversation.</div>
          ) : (
            <>
              <div className="border-b border-ink-700 px-4 py-3 flex items-center justify-between">
                <p className="text-sm font-medium text-white">
                  {activeConversation.isGroup
                    ? activeConversation.name || activeConversation.participants.map((p) => p.displayName).join(", ")
                    : activeConversation.participants[0]?.displayName}
                </p>
                {!activeConversation.isGroup && activeConversation.participants[0] && (
                  <div className="flex gap-3">
                    <button
                      onClick={() =>
                        call.startCall(activeConversation.id, "audio", activeConversation.participants[0])
                      }
                      disabled={call.snapshot.status !== "idle"}
                      className="text-mist-400 hover:text-signal-400 disabled:opacity-40 transition-colors"
                      aria-label="Voice call"
                    >
                      📞
                    </button>
                    <button
                      onClick={() =>
                        call.startCall(activeConversation.id, "video", activeConversation.participants[0])
                      }
                      disabled={call.snapshot.status !== "idle"}
                      className="text-mist-400 hover:text-signal-400 disabled:opacity-40 transition-colors"
                      aria-label="Video call"
                    >
                      🎥
                    </button>
                  </div>
                )}
              </div>
              <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
                {messages.map((m) => {
                  const mine = m.sender.id === user?.id;
                  return (
                    <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                      {activeConversation.isGroup && !mine && (
                        <span className="text-xs text-mist-500 px-1 mb-0.5">{m.sender.displayName}</span>
                      )}
                      <div
                        className={`max-w-[75%] rounded-xl px-3 py-2 text-sm ${
                          mine ? "bg-signal-500 text-white" : "bg-ink-700 text-mist-200"
                        }`}
                      >
                        {m.content}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="px-4 h-5 text-xs text-mist-500">{typingUser}</div>
              {replySuggestions.length > 0 && (
                <div className="px-3 pb-2 flex gap-1.5 flex-wrap">
                  {replySuggestions.map((s, i) => (
                    <button
                      key={i}
                      onClick={() => setDraft(s)}
                      className="text-xs rounded-full bg-signal-500/10 border border-signal-500/30 text-mist-200 px-3 py-1.5 hover:bg-signal-500/20 transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={sendMessage} className="border-t border-ink-700 px-3 py-3 flex gap-2">
                <input
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    handleTyping();
                  }}
                  placeholder="Message…"
                  className="flex-1 rounded-lg bg-ink-900 border border-ink-700 px-3 py-2 text-sm text-white placeholder:text-mist-500 focus:border-signal-500 outline-none"
                />
                <button className="rounded-lg bg-signal-500 hover:bg-signal-600 text-white text-sm px-4 py-2">
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
