"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { NavBar } from "@/components/NavBar";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

interface ProfileUser {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  createdAt: string;
  _count: { posts: number };
}
interface Post {
  id: string;
  content: string;
  mediaUrls: string[];
  createdAt: string;
  likeCount: number;
}
interface Plan {
  id: string;
  name: string;
  priceCents: number;
}

const TIP_PRESETS_CENTS = [200, 500, 1000, 2500];

export default function ProfilePage() {
  const params = useParams<{ username: string }>();
  const router = useRouter();
  const { hydrate, hydrated, accessToken, user } = useAuthStore();

  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [paymentsConfigured, setPaymentsConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [tipping, setTipping] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // New-plan form (own profile only)
  const [planName, setPlanName] = useState("");
  const [planPrice, setPlanPrice] = useState("5.00");
  const [creatingPlan, setCreatingPlan] = useState(false);

  const isOwnProfile = user?.username === params.username;

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    if (!accessToken) {
      router.replace("/login");
      return;
    }
    loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, accessToken, params.username]);

  async function loadProfile() {
    setLoading(true);
    setNotFound(false);
    const [userRes, postsRes, plansRes, statusRes] = await Promise.all([
      apiFetch(`/api/users/${params.username}`),
      apiFetch(`/api/posts?author=${params.username}&limit=20`),
      apiFetch(`/api/payments/memberships/plans/${params.username}`),
      apiFetch(`/api/payments/status`),
    ]);

    if (!userRes.ok) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const userData = await userRes.json();
    setProfile(userData.user);

    if (postsRes.ok) setPosts((await postsRes.json()).posts);
    if (plansRes.ok) setPlans((await plansRes.json()).plans);
    if (statusRes.ok) setPaymentsConfigured((await statusRes.json()).configured);

    setLoading(false);
  }

  async function sendTip(amountCents: number) {
    setTipping(true);
    setMessage(null);
    const res = await apiFetch("/api/payments/tips/checkout", {
      method: "POST",
      body: JSON.stringify({ recipientUsername: params.username, amountCents }),
    });
    const data = await res.json();
    if (res.ok && data.url) {
      window.location.href = data.url; // redirect to Stripe Checkout
    } else {
      setMessage(data.error || "Couldn't start checkout.");
      setTipping(false);
    }
  }

  async function subscribeToPlan(planId: string) {
    setMessage(null);
    const res = await apiFetch("/api/payments/memberships/checkout", {
      method: "POST",
      body: JSON.stringify({ planId }),
    });
    const data = await res.json();
    if (res.ok && data.url) {
      window.location.href = data.url;
    } else {
      setMessage(data.error || "Couldn't start checkout.");
    }
  }

  async function createPlan(e: React.FormEvent) {
    e.preventDefault();
    setCreatingPlan(true);
    setMessage(null);
    const priceCents = Math.round(parseFloat(planPrice) * 100);
    const res = await apiFetch("/api/payments/memberships/plans", {
      method: "POST",
      body: JSON.stringify({ name: planName, priceCents }),
    });
    const data = await res.json();
    if (res.ok) {
      setPlans((prev) => [...prev, data.plan]);
      setPlanName("");
      setPlanPrice("5.00");
    } else {
      setMessage(data.error || "Couldn't create plan.");
    }
    setCreatingPlan(false);
  }

  return (
    <div className="min-h-screen bg-ink-950">
      <NavBar />
      <main className="max-w-2xl mx-auto px-5 py-6">
        {loading ? (
          <p className="text-mist-500 text-sm text-center py-10">Loading profile…</p>
        ) : notFound || !profile ? (
          <p className="text-mist-500 text-sm text-center py-10">User not found.</p>
        ) : (
          <>
            <div className="flex items-start justify-between mb-6">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-signal-500/20 text-signal-400 flex items-center justify-center text-2xl font-display font-medium">
                  {profile.displayName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h1 className="text-lg font-display font-medium text-white">{profile.displayName}</h1>
                  <p className="text-sm text-mist-500">
                    @{profile.username} · {profile._count.posts} posts
                  </p>
                  {profile.bio && <p className="text-sm text-mist-400 mt-1 max-w-md">{profile.bio}</p>}
                </div>
              </div>

              {!isOwnProfile && paymentsConfigured && (
                <div className="flex flex-wrap gap-1.5 max-w-[160px] justify-end">
                  {TIP_PRESETS_CENTS.map((cents) => (
                    <button
                      key={cents}
                      onClick={() => sendTip(cents)}
                      disabled={tipping}
                      className="text-xs rounded-full bg-ember-500/20 text-ember-400 border border-ember-500/30 px-2.5 py-1 hover:bg-ember-500/30 transition-colors disabled:opacity-50"
                    >
                      Tip ${(cents / 100).toFixed(0)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!paymentsConfigured && !isOwnProfile && (
              <p className="text-xs text-mist-500 mb-4">
                Tips and memberships aren't configured on this server yet.
              </p>
            )}
            {message && <p className="text-sm text-red-400 mb-4">{message}</p>}

            {/* Membership plans */}
            {(plans.length > 0 || isOwnProfile) && paymentsConfigured && (
              <section className="mb-8 rounded-xl bg-ink-800 border border-ink-700 p-4">
                <h2 className="text-sm font-medium text-white mb-3">Memberships</h2>

                {plans.length === 0 && (
                  <p className="text-sm text-mist-500 mb-3">
                    {isOwnProfile ? "You haven't created a membership plan yet." : "No plans yet."}
                  </p>
                )}

                <ul className="space-y-2 mb-3">
                  {plans.map((plan) => (
                    <li
                      key={plan.id}
                      className="flex items-center justify-between rounded-lg bg-ink-900 border border-ink-700 px-3 py-2"
                    >
                      <div>
                        <p className="text-sm text-white">{plan.name}</p>
                        <p className="text-xs text-mist-500">${(plan.priceCents / 100).toFixed(2)}/month</p>
                      </div>
                      {!isOwnProfile && (
                        <button
                          onClick={() => subscribeToPlan(plan.id)}
                          className="text-xs rounded-lg bg-signal-500 hover:bg-signal-600 text-white px-3 py-1.5"
                        >
                          Subscribe
                        </button>
                      )}
                    </li>
                  ))}
                </ul>

                {isOwnProfile && (
                  <form onSubmit={createPlan} className="flex gap-2 pt-2 border-t border-ink-700">
                    <input
                      value={planName}
                      onChange={(e) => setPlanName(e.target.value)}
                      placeholder="Plan name (e.g. Supporter)"
                      required
                      className="flex-1 min-w-0 rounded-lg bg-ink-900 border border-ink-700 px-3 py-1.5 text-sm text-white placeholder:text-mist-500 focus:border-signal-500 outline-none"
                    />
                    <input
                      value={planPrice}
                      onChange={(e) => setPlanPrice(e.target.value)}
                      type="number"
                      min="1"
                      step="0.01"
                      className="w-20 rounded-lg bg-ink-900 border border-ink-700 px-2 py-1.5 text-sm text-white focus:border-signal-500 outline-none"
                    />
                    <button
                      disabled={creatingPlan}
                      className="rounded-lg bg-signal-500 hover:bg-signal-600 disabled:opacity-50 text-white text-sm px-3 py-1.5"
                    >
                      {creatingPlan ? "…" : "Create"}
                    </button>
                  </form>
                )}
              </section>
            )}

            {/* Posts */}
            <ul className="space-y-3">
              {posts.map((post) => (
                <li key={post.id} className="rounded-xl bg-ink-800 border border-ink-700 p-4">
                  <p className="text-mist-200 whitespace-pre-wrap">{post.content}</p>
                  {post.mediaUrls.length > 0 && (
                    <div className={`grid gap-1.5 mt-2 ${post.mediaUrls.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                      {post.mediaUrls.map((url) => (
                        <img key={url} src={url} alt="" className="rounded-lg border border-ink-700 max-h-80 w-full object-cover" />
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-mist-500 mt-2">
                    {new Date(post.createdAt).toLocaleDateString()} · {post.likeCount} likes
                  </p>
                </li>
              ))}
              {posts.length === 0 && <p className="text-sm text-mist-500 text-center py-8">No posts yet.</p>}
            </ul>
          </>
        )}
      </main>
    </div>
  );
}
