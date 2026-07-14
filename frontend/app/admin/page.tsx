"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { NavBar } from "@/components/NavBar";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

interface Stats {
  userCount: number;
  postCount: number;
  messageCount: number;
  activeToday: number;
  openReports: number;
  totalTipsCents: number;
}
interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  isAdmin: boolean;
  banned: boolean;
  createdAt: string;
  _count: { posts: number };
}
interface Report {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  createdAt: string;
  reporter: { username: string; displayName: string };
}
interface AuditEntry {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  createdAt: string;
  actor: { username: string; displayName: string };
}

type Tab = "overview" | "users" | "reports" | "audit";

export default function AdminPage() {
  const router = useRouter();
  const { hydrate, hydrated, accessToken } = useAuthStore();

  const [tab, setTab] = useState<Tab>("overview");
  const [forbidden, setForbidden] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [reports, setReports] = useState<Report[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    if (!accessToken) {
      router.replace("/login");
      return;
    }
    loadForTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, accessToken, tab]);

  async function loadForTab(t: Tab) {
    setLoading(true);
    if (t === "overview") {
      const res = await apiFetch("/api/admin/stats");
      if (res.status === 403) return setForbidden(true);
      if (res.ok) setStats(await res.json());
    } else if (t === "users") {
      const res = await apiFetch(`/api/admin/users?q=${encodeURIComponent(userQuery)}`);
      if (res.status === 403) return setForbidden(true);
      if (res.ok) setUsers((await res.json()).users);
    } else if (t === "reports") {
      const res = await apiFetch("/api/admin/reports?status=OPEN");
      if (res.status === 403) return setForbidden(true);
      if (res.ok) setReports((await res.json()).reports);
    } else if (t === "audit") {
      const res = await apiFetch("/api/admin/audit-log");
      if (res.status === 403) return setForbidden(true);
      if (res.ok) setAuditLog((await res.json()).entries);
    }
    setLoading(false);
  }

  async function toggleBan(u: AdminUser) {
    const action = u.banned ? "unban" : "ban";
    const res = await apiFetch(`/api/admin/users/${u.id}/${action}`, { method: "POST" });
    if (res.ok) {
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, banned: !x.banned } : x)));
    }
  }

  async function resolveReport(id: string, status: "RESOLVED" | "DISMISSED") {
    const res = await apiFetch(`/api/admin/reports/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ status }),
    });
    if (res.ok) setReports((prev) => prev.filter((r) => r.id !== id));
  }

  if (forbidden) {
    return (
      <div className="min-h-screen bg-ink-950">
        <NavBar />
        <div className="max-w-md mx-auto px-5 py-16 text-center">
          <p className="text-mist-400">You don't have access to the admin panel.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-950">
      <NavBar />
      <main className="max-w-3xl mx-auto px-5 py-6">
        <h1 className="text-lg font-display font-medium text-white mb-4">Admin</h1>

        <div className="flex gap-1 mb-6 bg-ink-800 rounded-lg p-1 w-fit">
          {(["overview", "users", "reports", "audit"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`text-sm px-3 py-1.5 rounded-md capitalize transition-colors ${
                tab === t ? "bg-signal-500 text-white" : "text-mist-400 hover:text-white"
              }`}
            >
              {t}
              {t === "reports" && stats && stats.openReports > 0 ? ` (${stats.openReports})` : ""}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-mist-500 text-sm">Loading…</p>
        ) : tab === "overview" && stats ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { label: "Users", value: stats.userCount },
              { label: "Posts", value: stats.postCount },
              { label: "Messages", value: stats.messageCount },
              { label: "Active today", value: stats.activeToday },
              { label: "Open reports", value: stats.openReports },
              { label: "Tips collected", value: `$${(stats.totalTipsCents / 100).toFixed(2)}` },
            ].map((card) => (
              <div key={card.label} className="rounded-xl bg-ink-800 border border-ink-700 p-4">
                <p className="text-2xl font-display font-medium text-white">{card.value}</p>
                <p className="text-xs text-mist-500 mt-1">{card.label}</p>
              </div>
            ))}
          </div>
        ) : tab === "users" ? (
          <div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadForTab("users");
              }}
              className="mb-3"
            >
              <input
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search by username or email…"
                className="w-full rounded-lg bg-ink-800 border border-ink-700 px-3 py-2 text-sm text-white placeholder:text-mist-500 focus:border-signal-500 outline-none"
              />
            </form>
            <ul className="space-y-2">
              {users.map((u) => (
                <li
                  key={u.id}
                  className="flex items-center justify-between rounded-xl bg-ink-800 border border-ink-700 p-3"
                >
                  <div>
                    <p className="text-sm text-white">
                      {u.displayName} <span className="text-mist-500">@{u.username}</span>
                      {u.isAdmin && <span className="text-xs text-signal-400 ml-2">admin</span>}
                      {u.banned && <span className="text-xs text-red-400 ml-2">banned</span>}
                    </p>
                    <p className="text-xs text-mist-500">
                      {u.email} · {u._count.posts} posts
                    </p>
                  </div>
                  {!u.isAdmin && (
                    <button
                      onClick={() => toggleBan(u)}
                      className={`text-xs rounded-lg px-3 py-1.5 transition-colors ${
                        u.banned
                          ? "bg-ink-700 text-mist-300 hover:bg-ink-600"
                          : "bg-red-950/40 text-red-400 border border-red-900 hover:bg-red-950/60"
                      }`}
                    >
                      {u.banned ? "Unban" : "Ban"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : tab === "reports" ? (
          <ul className="space-y-2">
            {reports.length === 0 && <p className="text-sm text-mist-500 text-center py-8">No open reports.</p>}
            {reports.map((r) => (
              <li key={r.id} className="rounded-xl bg-ink-800 border border-ink-700 p-3">
                <p className="text-sm text-white">
                  {r.targetType} <span className="text-mist-500">#{r.targetId.slice(0, 8)}</span>
                </p>
                <p className="text-sm text-mist-300 mt-1">{r.reason}</p>
                <p className="text-xs text-mist-500 mt-1">
                  Reported by {r.reporter.displayName} · {new Date(r.createdAt).toLocaleString()}
                </p>
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => resolveReport(r.id, "RESOLVED")}
                    className="text-xs rounded-lg bg-signal-500 hover:bg-signal-600 text-white px-3 py-1.5"
                  >
                    Mark resolved
                  </button>
                  <button
                    onClick={() => resolveReport(r.id, "DISMISSED")}
                    className="text-xs rounded-lg bg-ink-700 hover:bg-ink-600 text-mist-300 px-3 py-1.5"
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="space-y-1.5">
            {auditLog.map((entry) => (
              <li key={entry.id} className="rounded-lg bg-ink-800 border border-ink-700 px-3 py-2 text-sm">
                <span className="text-white">{entry.actor.displayName}</span>{" "}
                <span className="text-mist-400">{entry.action}</span>
                {entry.targetType && <span className="text-mist-500"> · {entry.targetType}</span>}
                <span className="text-xs text-mist-500 block">{new Date(entry.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
