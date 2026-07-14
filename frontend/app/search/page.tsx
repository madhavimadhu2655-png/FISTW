"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { NavBar } from "@/components/NavBar";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

interface UserResult {
  id: string;
  username: string;
  displayName: string;
  bio: string;
}
interface PostResult {
  id: string;
  content: string;
  createdAt: string;
  author: { username: string; displayName: string };
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-ink-950">
          <NavBar />
        </div>
      }
    >
      <SearchResults />
    </Suspense>
  );
}

function SearchResults() {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get("q") || "";
  const { hydrate, hydrated, accessToken } = useAuthStore();

  const [users, setUsers] = useState<UserResult[]>([]);
  const [posts, setPosts] = useState<PostResult[]>([]);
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
    if (!q) {
      setLoading(false);
      return;
    }
    setLoading(true);
    apiFetch(`/api/search?q=${encodeURIComponent(q)}`)
      .then((res) => (res.ok ? res.json() : { users: [], posts: [] }))
      .then((data) => {
        setUsers(data.users);
        setPosts(data.posts);
      })
      .finally(() => setLoading(false));
  }, [hydrated, accessToken, q]);

  return (
    <div className="min-h-screen bg-ink-950">
      <NavBar />
      <main className="max-w-2xl mx-auto px-5 py-6">
        <h1 className="text-lg font-display font-medium text-white mb-4">
          {q ? (
            <>
              Results for <span className="text-signal-400">"{q}"</span>
            </>
          ) : (
            "Search"
          )}
        </h1>

        {loading ? (
          <p className="text-mist-500 text-sm">Searching…</p>
        ) : !q ? (
          <p className="text-mist-500 text-sm">Type something in the search box above.</p>
        ) : users.length === 0 && posts.length === 0 ? (
          <p className="text-mist-500 text-sm">No results found.</p>
        ) : (
          <div className="space-y-8">
            {users.length > 0 && (
              <section>
                <h2 className="text-xs uppercase tracking-wide text-mist-500 mb-2">People</h2>
                <ul className="space-y-2">
                  {users.map((u) => (
                    <li key={u.id} className="rounded-xl bg-ink-800 border border-ink-700 p-3">
                      <p className="text-sm font-medium text-white">{u.displayName}</p>
                      <p className="text-xs text-mist-500">@{u.username}</p>
                      {u.bio && <p className="text-sm text-mist-400 mt-1">{u.bio}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {posts.length > 0 && (
              <section>
                <h2 className="text-xs uppercase tracking-wide text-mist-500 mb-2">Posts</h2>
                <ul className="space-y-2">
                  {posts.map((p) => (
                    <li key={p.id} className="rounded-xl bg-ink-800 border border-ink-700 p-3">
                      <p className="text-xs text-mist-500 mb-1">
                        {p.author.displayName} · @{p.author.username}
                      </p>
                      <p className="text-sm text-mist-200 whitespace-pre-wrap">{p.content}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
