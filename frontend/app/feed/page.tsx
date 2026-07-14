"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { NavBar } from "@/components/NavBar";
import { StoriesBar } from "@/components/StoriesBar";
import { apiFetch } from "@/lib/api";
import { uploadMedia } from "@/lib/upload";
import { useAuthStore } from "@/lib/auth-store";

interface Post {
  id: string;
  content: string;
  mediaUrls: string[];
  createdAt: string;
  author: { id: string; username: string; displayName: string; avatarUrl: string | null };
  likeCount: number;
  likedByMe: boolean;
}

export default function FeedPage() {
  const router = useRouter();
  const { hydrate, hydrated, accessToken, user } = useAuthStore();

  const [posts, setPosts] = useState<Post[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedMode, setFeedMode] = useState<"latest" | "forYou">("latest");
  const [draft, setDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<{ url: string; previewFile: File }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [captionSuggestions, setCaptionSuggestions] = useState<string[]>([]);
  const [coaching, setCoaching] = useState(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    if (!accessToken) {
      router.replace("/login");
      return;
    }
    loadFeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, accessToken, feedMode]);

  async function loadFeed() {
    setLoading(true);
    if (feedMode === "forYou") {
      const res = await apiFetch("/api/posts/recommended");
      if (res.ok) {
        const data = await res.json();
        setPosts(data.posts);
        setNextCursor(null); // AI feed is a ranked snapshot, not paginated
      }
    } else {
      const res = await apiFetch("/api/posts?limit=20");
      if (res.ok) {
        const data = await res.json();
        setPosts(data.posts);
        setNextCursor(data.nextCursor);
      }
    }
    setLoading(false);
  }

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    const res = await apiFetch(`/api/posts?limit=20&cursor=${nextCursor}`);
    if (res.ok) {
      const data = await res.json();
      setPosts((prev) => [...prev, ...data.posts]);
      setNextCursor(data.nextCursor);
    }
    setLoadingMore(false);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const result = await uploadMedia(file);
      setPendingMedia((prev) => [...prev, { url: result.url, previewFile: file }]);
    } catch (err: any) {
      setUploadError(err.message || "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function removePendingMedia(url: string) {
    setPendingMedia((prev) => prev.filter((m) => m.url !== url));
  }

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() && pendingMedia.length === 0) return;
    setPosting(true);
    const res = await apiFetch("/api/posts", {
      method: "POST",
      body: JSON.stringify({ content: draft.trim(), mediaUrls: pendingMedia.map((m) => m.url) }),
    });
    if (res.ok) {
      const data = await res.json();
      setPosts((prev) => [data.post, ...prev]);
      setDraft("");
      setPendingMedia([]);
      setCaptionSuggestions([]);
    } else {
      const data = await res.json().catch(() => ({}));
      if (res.status === 422) setUploadError(data.error || "Post blocked by moderation.");
    }
    setPosting(false);
  }

  async function getCaptionCoaching() {
    setCoaching(true);
    try {
      const res = await apiFetch("/api/ai/suggest-captions", {
        method: "POST",
        body: JSON.stringify({ draft }),
      });
      if (res.ok) {
        const data = await res.json();
        setCaptionSuggestions(data.suggestions);
      }
    } finally {
      setCoaching(false);
    }
  }

  async function reportPost(postId: string) {
    const reason = window.prompt("Why are you reporting this post?");
    if (!reason || !reason.trim()) return;
    await apiFetch("/api/reports", {
      method: "POST",
      body: JSON.stringify({ targetType: "POST", targetId: postId, reason: reason.trim() }),
    });
    alert("Thanks — this post has been reported to moderators.");
  }

  async function toggleLike(post: Post) {
    // Optimistic update — feels instant, corrected if the request fails
    const wasLiked = post.likedByMe;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, likedByMe: !wasLiked, likeCount: p.likeCount + (wasLiked ? -1 : 1) }
          : p
      )
    );

    const res = await apiFetch(`/api/posts/${post.id}/like`, { method: wasLiked ? "DELETE" : "POST" });
    if (!res.ok) {
      // revert on failure
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, likedByMe: wasLiked, likeCount: post.likeCount } : p))
      );
    }
  }

  return (
    <div className="min-h-screen bg-ink-950">
      <NavBar />

      <main className="max-w-2xl mx-auto px-5 py-6">
        <StoriesBar />

        <div className="flex gap-1 mb-4 bg-ink-800 rounded-lg p-1 w-fit">
          {[
            { key: "latest" as const, label: "Following" },
            { key: "forYou" as const, label: "For You ✨" },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFeedMode(tab.key)}
              className={`text-sm px-3 py-1.5 rounded-md transition-colors ${
                feedMode === tab.key ? "bg-signal-500 text-white" : "text-mist-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handlePost} className="mb-6">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`What's on your mind, ${user?.displayName?.split(" ")[0] || ""}?`}
            rows={3}
            maxLength={2000}
            className="w-full rounded-xl bg-ink-800 border border-ink-700 px-4 py-3 text-white placeholder:text-mist-500 focus:border-signal-500 outline-none resize-none"
          />

          {pendingMedia.length > 0 && (
            <div className="flex gap-2 mt-2 flex-wrap">
              {pendingMedia.map((m) => (
                <div key={m.url} className="relative">
                  <img src={m.url} alt="" className="w-20 h-20 rounded-lg object-cover border border-ink-700" />
                  <button
                    type="button"
                    onClick={() => removePendingMedia(m.url)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-ink-900 border border-ink-700 text-mist-400 text-xs flex items-center justify-center hover:text-white"
                    aria-label="Remove image"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {uploadError && <p className="text-xs text-red-400 mt-2">{uploadError}</p>}

          {captionSuggestions.length > 0 && (
            <div className="flex flex-col gap-1.5 mt-2">
              {captionSuggestions.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setDraft(s);
                    setCaptionSuggestions([]);
                  }}
                  className="text-left text-sm rounded-lg bg-signal-500/10 border border-signal-500/30 text-mist-200 px-3 py-2 hover:bg-signal-500/20 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between mt-2">
            <div className="flex items-center gap-3">
              <label className="text-sm text-mist-400 hover:text-signal-400 cursor-pointer transition-colors">
                {uploading ? "Uploading…" : "📷 Add photo"}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleFileSelect}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={getCaptionCoaching}
                disabled={coaching}
                className="text-sm text-mist-400 hover:text-signal-400 transition-colors disabled:opacity-50"
              >
                {coaching ? "Thinking…" : "✨ AI Coach"}
              </button>
            </div>
            <button
              type="submit"
              disabled={posting || uploading || (!draft.trim() && pendingMedia.length === 0)}
              className="rounded-xl bg-signal-500 hover:bg-signal-600 disabled:opacity-50 text-white text-sm font-medium px-5 py-2 transition-colors"
            >
              {posting ? "Posting…" : "Post"}
            </button>
          </div>
        </form>

        {loading ? (
          <p className="text-mist-500 text-sm text-center py-10">Loading feed…</p>
        ) : posts.length === 0 ? (
          <p className="text-mist-500 text-sm text-center py-10">
            No posts yet. Be the first to share something.
          </p>
        ) : (
          <ul className="space-y-3">
            {posts.map((post) => (
              <li key={post.id} className="rounded-xl bg-ink-800 border border-ink-700 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Link href={`/profile/${post.author.username}`} className="w-8 h-8 rounded-full bg-signal-500/20 text-signal-400 flex items-center justify-center text-sm font-medium font-display shrink-0">
                    {post.author.displayName.charAt(0).toUpperCase()}
                  </Link>
                  <div>
                    <Link href={`/profile/${post.author.username}`} className="text-sm font-medium text-white leading-tight hover:underline">
                      {post.author.displayName}
                    </Link>
                    <p className="text-xs text-mist-500 leading-tight">
                      @{post.author.username} · {new Date(post.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                <p className="text-mist-200 whitespace-pre-wrap">{post.content}</p>
                {post.mediaUrls.length > 0 && (
                  <div className={`grid gap-1.5 mt-2 ${post.mediaUrls.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                    {post.mediaUrls.map((url) => (
                      <img
                        key={url}
                        src={url}
                        alt=""
                        className="rounded-lg border border-ink-700 max-h-96 w-full object-cover"
                      />
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-4 mt-3">
                  <button
                    onClick={() => toggleLike(post)}
                    className={`flex items-center gap-1.5 text-sm transition-colors ${
                      post.likedByMe ? "text-ember-400" : "text-mist-500 hover:text-ember-400"
                    }`}
                  >
                    <span>{post.likedByMe ? "★" : "☆"}</span>
                    <span>{post.likeCount}</span>
                  </button>
                  <button
                    onClick={() => reportPost(post.id)}
                    className="text-xs text-mist-600 hover:text-red-400 transition-colors"
                  >
                    Report
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {nextCursor && (
          <div className="text-center mt-6">
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="text-sm text-signal-400 hover:text-signal-300 disabled:opacity-50"
            >
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
