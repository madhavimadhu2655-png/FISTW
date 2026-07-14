"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { uploadMedia } from "@/lib/upload";

interface StoryItem {
  id: string;
  mediaUrl: string;
  caption: string;
  createdAt: string;
  seen: boolean;
}
interface AuthorGroup {
  author: { id: string; username: string; displayName: string; avatarUrl: string | null };
  items: StoryItem[];
  hasUnseen: boolean;
}

const STORY_DURATION_MS = 5000;

export function StoriesBar() {
  const [groups, setGroups] = useState<AuthorGroup[]>([]);
  const [activeGroupIdx, setActiveGroupIdx] = useState<number | null>(null);
  const [activeItemIdx, setActiveItemIdx] = useState(0);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadStories();
  }, []);

  async function loadStories() {
    const res = await apiFetch("/api/stories");
    if (res.ok) {
      const data = await res.json();
      setGroups(data.authors);
    }
  }

  async function handleCreateStory(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadMedia(file);
      await apiFetch("/api/stories", {
        method: "POST",
        body: JSON.stringify({ mediaUrl: uploaded.url }),
      });
      await loadStories();
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function openGroup(idx: number) {
    setActiveGroupIdx(idx);
    setActiveItemIdx(0);
  }

  function closeViewer() {
    setActiveGroupIdx(null);
    if (progressTimer.current) clearTimeout(progressTimer.current);
  }

  function advance() {
    if (activeGroupIdx === null) return;
    const group = groups[activeGroupIdx];
    if (activeItemIdx < group.items.length - 1) {
      setActiveItemIdx((i) => i + 1);
    } else if (activeGroupIdx < groups.length - 1) {
      openGroup(activeGroupIdx + 1);
    } else {
      closeViewer();
    }
  }

  // Mark current story viewed + auto-advance timer
  useEffect(() => {
    if (activeGroupIdx === null) return;
    const group = groups[activeGroupIdx];
    const item = group.items[activeItemIdx];
    apiFetch(`/api/stories/${item.id}/view`, { method: "POST" });

    if (progressTimer.current) clearTimeout(progressTimer.current);
    progressTimer.current = setTimeout(advance, STORY_DURATION_MS);
    return () => {
      if (progressTimer.current) clearTimeout(progressTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroupIdx, activeItemIdx]);

  const activeGroup = activeGroupIdx !== null ? groups[activeGroupIdx] : null;
  const activeItem = activeGroup ? activeGroup.items[activeItemIdx] : null;

  return (
    <>
      <div className="flex gap-3 overflow-x-auto pb-4 mb-2 -mx-1 px-1">
        <label className="flex flex-col items-center gap-1 shrink-0 cursor-pointer">
          <div className="w-14 h-14 rounded-full border-2 border-dashed border-ink-600 flex items-center justify-center text-mist-400 hover:border-signal-500 hover:text-signal-400 transition-colors">
            {uploading ? "…" : "+"}
          </div>
          <span className="text-xs text-mist-500">Your story</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleCreateStory}
            disabled={uploading}
            className="hidden"
          />
        </label>

        {groups.map((g, idx) => (
          <button key={g.author.id} onClick={() => openGroup(idx)} className="flex flex-col items-center gap-1 shrink-0">
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center font-display font-medium text-white ${
                g.hasUnseen
                  ? "ring-2 ring-signal-500 ring-offset-2 ring-offset-ink-950"
                  : "ring-2 ring-ink-700 ring-offset-2 ring-offset-ink-950"
              } bg-ink-700`}
            >
              {g.author.displayName.charAt(0).toUpperCase()}
            </div>
            <span className="text-xs text-mist-500 max-w-[56px] truncate">{g.author.displayName}</span>
          </button>
        ))}
      </div>

      {activeGroup && activeItem && (
        <div className="fixed inset-0 bg-black/95 z-50 flex items-center justify-center" onClick={closeViewer}>
          <div className="absolute top-3 left-3 right-3 flex gap-1">
            {activeGroup.items.map((_, i) => (
              <div key={i} className="h-0.5 flex-1 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full bg-white"
                  style={{ width: i < activeItemIdx ? "100%" : i === activeItemIdx ? "100%" : "0%" }}
                />
              </div>
            ))}
          </div>

          <button
            onClick={closeViewer}
            className="absolute top-6 right-4 text-white/70 hover:text-white text-2xl leading-none"
            aria-label="Close"
          >
            ×
          </button>

          <p className="absolute top-8 left-4 text-white text-sm font-medium">{activeGroup.author.displayName}</p>

          <img
            src={activeItem.mediaUrl}
            alt=""
            className="max-h-[85vh] max-w-[90vw] rounded-lg object-contain"
            onClick={(e) => e.stopPropagation()}
          />

          {/* Tap zones for prev/next */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (activeItemIdx > 0) setActiveItemIdx((i) => i - 1);
            }}
            className="absolute left-0 top-0 bottom-0 w-1/3"
            aria-label="Previous story"
          />
          <button
            onClick={(e) => {
              e.stopPropagation();
              advance();
            }}
            className="absolute right-0 top-0 bottom-0 w-1/3"
            aria-label="Next story"
          />
        </div>
      )}
    </>
  );
}
