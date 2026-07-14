"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth-store";

export default function HomePage() {
  const router = useRouter();
  const { hydrate, hydrated, accessToken } = useAuthStore();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    router.replace(accessToken ? "/feed" : "/login");
  }, [hydrated, accessToken, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink-950">
      <div className="w-2 h-2 rounded-full bg-signal-500 animate-pulse" />
    </div>
  );
}
