"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { NavBar } from "@/components/NavBar";

function SuccessContent() {
  const params = useSearchParams();
  const type = params.get("type");

  return (
    <div className="max-w-md mx-auto px-5 py-16 text-center">
      <div className="text-4xl mb-4">✅</div>
      <h1 className="text-lg font-display font-medium text-white mb-2">
        {type === "membership" ? "You're subscribed!" : "Tip sent!"}
      </h1>
      <p className="text-sm text-mist-500 mb-6">
        {type === "membership"
          ? "Your membership is now active. The creator has been notified."
          : "Thanks for supporting this creator — they've been notified."}
      </p>
      <Link href="/feed" className="text-signal-400 hover:text-signal-300 text-sm">
        Back to feed
      </Link>
    </div>
  );
}

export default function PaymentSuccessPage() {
  return (
    <div className="min-h-screen bg-ink-950">
      <NavBar />
      <Suspense fallback={null}>
        <SuccessContent />
      </Suspense>
    </div>
  );
}
