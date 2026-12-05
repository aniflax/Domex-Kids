import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CheckCircle2, Minus, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { RequireRole } from "@/lib/auth";
import {
  portalDelete,
  portalGet,
  portalPatch,
  portalPost,
  mediaUrl,
  type AppRole,
} from "@/lib/portal";

const ROLES: AppRole[] = ["customer", "staff", "admin"];

type CartItem = {
  id: number;
  quantity: number;
  expiresAt: string | null;
  color: string;
  size: string;
  sku: string | null;
  product: {
    documentId: string;
    title: string;
    photos: { url: string; formats?: Record<string, { url: string }> }[];
  } | null;
};

export const Route = createFileRoute("/cart")({
  head: () => ({ meta: [{ title: "Your cart — DomexKids" }] }),
  component: () => (
    <RequireRole roles={ROLES} redirect="/login">
      <CartPage />
    </RequireRole>
  ),
});

function Countdown({ expiresAt }: { expiresAt: string | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!expiresAt) return <span className="text-muted-foreground">Held</span>;
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return <span className="text-destructive">Expired</span>;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return (
    <span className="text-amber-700">
      Hold expires in {m}:{String(s).padStart(2, "0")}
    </span>
  );
}

function CartPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [placed, setPlaced] = useState<{ documentId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["catalog", "cart"],
    queryFn: () => portalGet<{ items: CartItem[] }>("/catalog/cart"),
    refetchInterval: 15000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["catalog", "cart"] });
    queryClient.invalidateQueries({ queryKey: ["catalog", "home"] });
  };

  const updateMutation = useMutation({
    mutationFn: (vars: { id: number; quantity: number }) =>
      portalPatch<{ ok: boolean; message?: string }>(`/catalog/cart/${vars.id}`, {
        quantity: vars.quantity,
      }),
    onSuccess: (res) => {
      if (res.ok) invalidate();
      else setError(res.message ?? "Could not update quantity");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update quantity"),
  });
  const removeMutation = useMutation({
    mutationFn: (id: number) => portalDelete(`/catalog/cart/${id}`),
    onSuccess: invalidate,
  });
  const confirmMutation = useMutation({
    mutationFn: () =>
      portalPost<{ ok: boolean; message?: string; order?: { documentId: string } }>(
        "/catalog/request",
      ),
    onSuccess: (res) => {
      if (res.ok && res.order) {
        setPlaced(res.order);
        invalidate();
      } else {
        setError(res.message ?? "Could not place order");
      }
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not place order"),
  });

  const items = data?.items ?? [];
  const totalUnits = items.reduce((n, i) => n + i.quantity, 0);

  if (placed) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center px-4">
        <div className="w-full max-w-md rounded-3xl border border-border bg-white p-8 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50">
            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
          </div>
          <h1 className="mt-4 font-serif text-3xl">Order confirmed</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your order{" "}
            <span className="font-medium text-foreground">#{placed.documentId.slice(0, 6)}</span> is
            with our staff for approval. Once approved, items will be reserved for pickup — you can
            track it in your account.
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <Link to="/account" className="btn-solid w-full">
              View my orders
            </Link>
            <Link to="/products" search={{ category: "" }} className="btn-outline w-full">
              Continue shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-28 pb-20 md:pt-32">
      <div className="container-x mx-auto max-w-3xl">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-[0.28em] text-brand">Your cart</div>
            <h1 className="mt-2 font-serif text-4xl md:text-5xl">Ready to confirm?</h1>
          </div>
          <Link to="/products" search={{ category: "" }} className="text-sm underline">
            Continue shopping
          </Link>
        </div>

        {isLoading && <p className="mt-8 text-sm text-muted-foreground">Loading your cart…</p>}

        {!isLoading && items.length === 0 && (
          <div className="mt-8 rounded-3xl border border-border bg-white p-10 text-center">
            <p className="text-sm text-muted-foreground">
              Your cart is empty. Pick a colour and size from the collection to add items.
            </p>
            <Link to="/products" search={{ category: "" }} className="btn-solid mt-5">
              Browse products
            </Link>
          </div>
        )}

        {items.length > 0 && (
          <div className="mt-8 grid gap-6 md:grid-cols-[1fr_20rem]">
            {/* Line items */}
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex gap-4 rounded-2xl border border-border bg-white p-4"
                >
                  <div className="h-24 w-20 shrink-0 overflow-hidden rounded-xl bg-muted">
                    {item.product?.photos?.[0] && (
                      <img
                        src={mediaUrl(item.product.photos[0])}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif text-lg">{item.product?.title ?? "Item"}</p>
                    <p className="text-sm text-muted-foreground">
                      {item.color} · Size {item.size}
                    </p>
                    <div className="mt-1 text-xs">
                      <Countdown expiresAt={item.expiresAt} />
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                      <div className="flex items-center rounded-full border border-border">
                        <button
                          onClick={() =>
                            updateMutation.mutate({ id: item.id, quantity: item.quantity - 1 })
                          }
                          disabled={item.quantity <= 1 || updateMutation.isPending}
                          className="grid h-8 w-8 place-items-center rounded-full disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center text-sm font-medium">{item.quantity}</span>
                        <button
                          onClick={() =>
                            updateMutation.mutate({ id: item.id, quantity: item.quantity + 1 })
                          }
                          disabled={updateMutation.isPending}
                          className="grid h-8 w-8 place-items-center rounded-full"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button
                        onClick={() => removeMutation.mutate(item.id)}
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Summary */}
            <aside className="rounded-3xl border border-border bg-white p-6">
              <h2 className="font-serif text-xl">Order summary</h2>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Line items</dt>
                  <dd>{items.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Total units</dt>
                  <dd>{totalUnits}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Payment</dt>
                  <dd>At counter</dd>
                </div>
              </dl>

              <div className="mt-5 rounded-2xl bg-secondary/60 p-3 text-xs text-muted-foreground">
                <ShieldCheck className="mb-1 h-4 w-4 text-brand" />
                Confirm your order and our staff will approve it. Stock is only reduced once
                approved.
              </div>

              {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

              <button
                onClick={() => confirmMutation.mutate()}
                disabled={confirmMutation.isPending}
                className="btn-solid mt-5 w-full"
              >
                {confirmMutation.isPending ? "Placing order…" : "Confirm order"}
              </button>
              <button
                onClick={() => navigate({ to: "/products", search: { category: "" } })}
                className="mt-2 w-full text-center text-xs text-muted-foreground underline"
              >
                Keep shopping
              </button>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
