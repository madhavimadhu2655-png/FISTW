"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { NotificationsBell } from "./NotificationsBell";

export function NavBar() {
  const router = useRouter();
  const { user, accessToken, clear, setUser } = useAuthStore();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!accessToken || !user) return;
    apiFetch("/api/users/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) setUser({ ...user, isAdmin: data.user.isAdmin });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    router.push(`/search?q=${encodeURIComponent(query.trim())}`);
  }

  return (
    <header className="border-b border-ink-700 bg-ink-950/80 backdrop-blur sticky top-0 z-10">
      <div className="max-w-2xl mx-auto flex items-center justify-between gap-4 px-5 py-4">
        <Link href="/feed" className="font-display font-semibold text-lg tracking-tight text-white shrink-0">
          Next<span className="text-signal-400">Social</span>
        </Link>

        <form onSubmit={handleSearch} className="flex-1 max-w-xs hidden sm:block">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people & posts"
            className="w-full rounded-lg bg-ink-800 border border-ink-700 px-3 py-1.5 text-sm text-white placeholder:text-mist-500 focus:border-signal-500 outline-none"
          />
        </form>

        <nav className="flex items-center gap-5 text-sm shrink-0">
          <Link href="/feed" className="text-mist-400 hover:text-white transition-colors">
            Feed
          </Link>
          <Link href="/chat" className="text-mist-400 hover:text-white transition-colors">
            Chat
          </Link>
          {user && (
            <Link href={`/profile/${user.username}`} className="text-mist-400 hover:text-white transition-colors">
              Profile
            </Link>
          )}
          {user?.isAdmin && (
            <Link href="/admin" className="text-ember-400 hover:text-ember-300 transition-colors">
              Admin
            </Link>
          )}
          {user && <NotificationsBell />}
          {user && (
            <button
              onClick={() => {
                clear();
                router.push("/login");
              }}
              className="text-mist-500 hover:text-ember-400 transition-colors"
            >
              Sign out
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
