"use client";

import Link from "next/link";
import { NavBar } from "@/components/NavBar";

export default function PaymentCancelPage() {
  return (
    <div className="min-h-screen bg-ink-950">
      <NavBar />
      <div className="max-w-md mx-auto px-5 py-16 text-center">
        <div className="text-4xl mb-4">⚪</div>
        <h1 className="text-lg font-display font-medium text-white mb-2">Checkout canceled</h1>
        <p className="text-sm text-mist-500 mb-6">No charge was made. You can try again anytime.</p>
        <Link href="/feed" className="text-signal-400 hover:text-signal-300 text-sm">
          Back to feed
        </Link>
      </div>
    </div>
  );
}
