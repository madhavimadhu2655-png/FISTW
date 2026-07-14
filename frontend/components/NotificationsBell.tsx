"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { getSocket } from "@/lib/socket";

interface Notification {
  id: string;
  type: "LIKE" | "GROUP_INVITE" | "NEW_MESSAGE";
  message: string;
  read: boolean;
  createdAt: string;
  postId: string | null;
  conversationId: string | null;
  actor: { id: string; username: string; displayName: string };
}

export function NotificationsBell() {
  const { accessToken } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!accessToken) return;
    load();

    const socket = getSocket(accessToken);
    socket.on("notification:new", (n: Notification) => {
      setNotifications((prev) => [n, ...prev].slice(0, 30));
      setUnreadCount((c) => c + 1);
    });
    return () => {
      socket.off("notification:new");
    };
  }, [accessToken]);

  async function load() {
    const res = await apiFetch("/api/notifications");
    if (res.ok) {
      const data = await res.json();
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    }
  }

  async function handleOpen() {
    const next = !open;
    setOpen(next);
    if (next && unreadCount > 0) {
      await apiFetch("/api/notifications/read-all", { method: "POST" });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    }
  }

  function targetHref(n: Notification): string {
    if (n.conversationId) return "/chat";
    return "/feed";
  }

  return (
    <div className="relative">
      <button
        onClick={handleOpen}
        className="relative text-mist-400 hover:text-white transition-colors"
        aria-label="Notifications"
      >
        🔔
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-ember-500 text-ink-950 text-[10px] font-medium flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto rounded-xl bg-ink-800 border border-ink-700 shadow-xl z-20">
          {notifications.length === 0 ? (
            <p className="text-sm text-mist-500 px-4 py-6 text-center">No notifications yet.</p>
          ) : (
            <ul className="divide-y divide-ink-700">
              {notifications.map((n) => (
                <li key={n.id}>
                  <Link
                    href={targetHref(n)}
                    onClick={() => setOpen(false)}
                    className={`block px-4 py-3 text-sm hover:bg-ink-700 transition-colors ${
                      n.read ? "text-mist-400" : "text-white"
                    }`}
                  >
                    <p>{n.message}</p>
                    <p className="text-xs text-mist-500 mt-0.5">{new Date(n.createdAt).toLocaleString()}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
