"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_URL } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

export default function RegisterPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);

  const [form, setForm] = useState({ username: "", email: "", displayName: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function update(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch(`${API_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(
          typeof data.error === "string"
            ? data.error
            : "Couldn't create your account. Check the fields and try again."
        );
        return;
      }

      setSession(data.user, data.accessToken, data.refreshToken);
      router.push("/feed");
    } catch {
      setError("Can't reach the server. Is the backend running?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink-950 px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="font-display font-semibold text-2xl text-white">
            Next<span className="text-signal-400">Social</span>
          </h1>
          <p className="text-mist-500 text-sm mt-2">Create your account</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {[
            { key: "displayName" as const, label: "Display name", placeholder: "Jane Doe" },
            { key: "username" as const, label: "Username", placeholder: "jane_doe" },
            { key: "email" as const, label: "Email", placeholder: "jane@example.com" },
          ].map(({ key, label, placeholder }) => (
            <div key={key}>
              <label htmlFor={key} className="block text-sm text-mist-400 mb-1.5">
                {label}
              </label>
              <input
                id={key}
                value={form[key]}
                onChange={update(key)}
                required
                className="w-full rounded-xl bg-ink-800 border border-ink-700 px-4 py-2.5 text-white placeholder:text-mist-500 focus:border-signal-500 outline-none"
                placeholder={placeholder}
              />
            </div>
          ))}
          <div>
            <label htmlFor="password" className="block text-sm text-mist-400 mb-1.5">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={form.password}
              onChange={update("password")}
              required
              minLength={8}
              className="w-full rounded-xl bg-ink-800 border border-ink-700 px-4 py-2.5 text-white placeholder:text-mist-500 focus:border-signal-500 outline-none"
              placeholder="At least 8 characters"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-400 bg-red-950/40 border border-red-900 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-signal-500 hover:bg-signal-600 disabled:opacity-60 text-white font-medium py-2.5 transition-colors"
          >
            {loading ? "Creating account…" : "Create account"}
          </button>
        </form>

        <p className="text-center text-sm text-mist-500 mt-6">
          Already have an account?{" "}
          <Link href="/login" className="text-signal-400 hover:text-signal-300">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
