import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LogOut, Package, ShoppingBag, User } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { portalGet, portalPatch, type PortalUser } from "@/lib/portal";

type OrderItem = { title: string; color: string; size: string; quantity: number };
type Order = {
  documentId: string;
  status: string;
  requestedAt: string | null;
  totalItems: number;
  items: OrderItem[];
};

export const Route = createFileRoute("/account")({
  head: () => ({ meta: [{ title: "My account — DomexKids" }] }),
  component: AccountPage,
});

const STATUS_STYLES: Record<string, string> = {
  requested: "bg-amber-50 text-amber-700 border-amber-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  picking: "bg-sky-50 text-sky-700 border-sky-200",
  ready: "bg-brand/10 text-brand border-brand/30",
  completed: "bg-muted text-muted-foreground border-border",
  cancelled: "bg-destructive/5 text-destructive border-destructive/20",
};

function AccountPage() {
  const { user, loading, logout, refresh } = useAuth();
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName ?? "");
      setPhone(user.phone ?? "");
    }
  }, [user]);

  const ordersQuery = useQuery({
    queryKey: ["catalog", "orders"],
    queryFn: () => portalGet<{ orders: Order[] }>("/catalog/orders"),
    enabled: Boolean(user),
    refetchInterval: 10000,
  });

  const saveMutation = useMutation({
    mutationFn: () => portalPatch<{ user: PortalUser }>("/auth/me", { fullName, phone }),
    onSuccess: async () => {
      setSaved(true);
      setError(null);
      await refresh();
      queryClient.invalidateQueries({ queryKey: ["catalog", "orders"] });
      setTimeout(() => setSaved(false), 2500);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save"),
  });

  if (loading) {
    return <div className="pt-40 text-center text-sm text-muted-foreground">Loading…</div>;
  }

  if (!user) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="max-w-sm rounded-3xl border border-border bg-card p-8 text-center">
          <User className="mx-auto h-8 w-8 text-brand" />
          <h1 className="mt-4 font-serif text-2xl">Please sign in</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to view your profile and orders.
          </p>
          <Link to="/login" className="btn-solid mt-6 w-full">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  const initial = (user.fullName ?? user.email ?? "?").charAt(0).toUpperCase();

  return (
    <div className="pt-28 pb-20 md:pt-32">
      <div className="container-x mx-auto max-w-4xl">
        <div className="text-xs uppercase tracking-[0.28em] text-brand">My account</div>
        <h1 className="mt-3 font-serif text-4xl md:text-5xl">Hello, {user.fullName ?? "there"}.</h1>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {/* Profile card */}
          <section className="rounded-3xl border border-border bg-white p-6">
            <div className="flex items-center gap-4">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
                {user.picture ? (
                  <img src={user.picture} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="font-serif text-xl text-brand">{initial}</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate font-serif text-xl">{user.fullName ?? user.email}</p>
                <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                <p className="mt-1 text-[0.68rem] uppercase tracking-wide text-brand">
                  {user.appRole.replace("_", " ")}
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-3">
              <div>
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Full name
                </label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Phone number
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 90000 00000"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm"
                />
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                  className="btn-solid"
                >
                  {saveMutation.isPending ? "Saving…" : "Save changes"}
                </button>
                {saved && <span className="text-sm text-emerald-600">Saved ✓</span>}
              </div>
            </div>

            <button
              onClick={logout}
              className="mt-6 inline-flex items-center gap-2 text-sm text-destructive hover:underline"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </section>

          {/* Quick links */}
          <section className="flex flex-col gap-4">
            <Link
              to="/cart"
              className="flex items-center gap-4 rounded-3xl border border-border bg-white p-6 transition-shadow hover:shadow-lift"
            >
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand/10">
                <ShoppingBag className="h-5 w-5 text-brand" />
              </div>
              <div>
                <p className="font-serif text-lg">My cart</p>
                <p className="text-sm text-muted-foreground">Items you've held for pickup.</p>
              </div>
            </Link>
            <Link
              to="/products"
              search={{ category: "" }}
              className="flex items-center gap-4 rounded-3xl border border-border bg-white p-6 transition-shadow hover:shadow-lift"
            >
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand/10">
                <Package className="h-5 w-5 text-brand" />
              </div>
              <div>
                <p className="font-serif text-lg">Continue shopping</p>
                <p className="text-sm text-muted-foreground">Browse the showroom collection.</p>
              </div>
            </Link>
          </section>
        </div>

        {/* Purchase history */}
        <section className="mt-12">
          <h2 className="font-serif text-2xl md:text-3xl">Purchase history</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Orders you've placed, and their approval status.
          </p>

          <div className="mt-6 space-y-4">
            {ordersQuery.isLoading && (
              <p className="text-sm text-muted-foreground">Loading orders…</p>
            )}
            {!ordersQuery.isLoading && (ordersQuery.data?.orders ?? []).length === 0 && (
              <div className="rounded-3xl border border-border bg-white p-8 text-center text-sm text-muted-foreground">
                You haven't placed any orders yet.
              </div>
            )}
            {(ordersQuery.data?.orders ?? []).map((o) => (
              <article key={o.documentId} className="rounded-3xl border border-border bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-serif text-lg">Order #{o.documentId.slice(0, 6)}</p>
                    <p className="text-xs text-muted-foreground">
                      {o.requestedAt ? new Date(o.requestedAt).toLocaleString() : "—"} ·{" "}
                      {o.totalItems} item(s)
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-medium capitalize ${
                      STATUS_STYLES[o.status] ?? "border-border bg-muted text-muted-foreground"
                    }`}
                  >
                    {o.status.replace("_", " ")}
                  </span>
                </div>
                <ul className="mt-4 divide-y divide-border">
                  {o.items.map((it, i) => (
                    <li key={i} className="flex items-center justify-between py-2 text-sm">
                      <span>{it.title}</span>
                      <span className="text-muted-foreground">
                        {it.color} / {it.size} × {it.quantity}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
