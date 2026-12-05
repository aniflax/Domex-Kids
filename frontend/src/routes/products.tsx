import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Lock, ShoppingBag, X } from "lucide-react";
import { Reveal } from "@/components/site/Reveal";
import { SectionHeading } from "@/components/site/SectionHeading";
import { images } from "@/lib/site-config";
import { portalGet, portalPost, mediaUrl, formatPrice } from "@/lib/portal";
import { RequireRole } from "@/lib/auth";
import type { AppRole } from "@/lib/portal";
import heroImg from "../assets/hero.jpg";

const ROLES: AppRole[] = ["customer", "staff", "admin"];

type Variant = {
  documentId: string;
  color: string;
  size: string;
  sku: string | null;
  photo: { url: string; formats?: Record<string, { url: string }> } | null;
  stock: number;
  available: number;
};

type CatalogProduct = {
  documentId: string;
  title: string;
  tagline: string | null;
  subText: string | null;
  description: string | null;
  price: number | null;
  photos: { url: string; formats?: Record<string, { url: string }> }[];
  category: { documentId: string; title: string } | null;
  subcategory: { documentId: string; title: string } | null;
  unlocked: boolean;
  variants: Variant[];
};

type CatalogResponse = {
  masterPassActive: boolean;
  cartCount: number;
  products: CatalogProduct[];
};

export const Route = createFileRoute("/products")({
  validateSearch: (search: Record<string, unknown>): { category?: string } => ({
    category: search.category ? String(search.category) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Products — DOMEX KIDS Wholesale Kids Wear" },
      {
        name: "description",
        content:
          "Explore boys shirts, t-shirts and jeans — wholesale kids wear collections for ages 1–16 years.",
      },
      { property: "og:title", content: "DOMEX KIDS Products" },
      {
        property: "og:description",
        content: "Wholesale kids wear collections — shirts, t-shirts, jeans.",
      },
      { property: "og:image", content: images.editorial1 },
      { property: "og:url", content: "/products" },
    ],
    links: [{ rel: "canonical", href: "/products" }],
  }),
  component: () => (
    <RequireRole roles={ROLES} redirect="/login">
      <Products />
    </RequireRole>
  ),
});

function productImage(p: CatalogProduct) {
  const first = p.photos?.[0];
  return first ? mediaUrl(first) : "";
}

function Products() {
  const { category } = Route.useSearch();
  const queryClient = useQueryClient();
  const [active, setActive] = useState<CatalogProduct | null>(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [unlockTarget, setUnlockTarget] = useState<CatalogProduct | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["catalog", "products"],
    queryFn: () => portalGet<CatalogResponse>("/catalog/products"),
    refetchInterval: 10000,
  });

  const products = data?.products ?? [];
  const categories = Array.from(
    new Map(
      products.filter((p) => p.category).map((p) => [p.category!.documentId, p.category!.title]),
    ).entries(),
  ).map(([documentId, title]) => ({ documentId, title }));

  const filtered = !category
    ? products
    : products.filter((p) => p.category?.documentId === category);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["catalog", "products"] });
    queryClient.invalidateQueries({ queryKey: ["catalog", "home"] });
  };

  const addMutation = useMutation({
    mutationFn: (vars: { variantDocumentId: string; quantity: number }) =>
      portalPost<{ ok: boolean; message?: string; available?: number }>("/catalog/cart", {
        variantDocumentId: vars.variantDocumentId,
        quantity: vars.quantity,
      }),
    onSuccess: (res) => {
      if (res.ok) {
        setAdded(true);
        setCartError(null);
        setQty(1);
        invalidate();
        setTimeout(() => setAdded(false), 2500);
      } else {
        setCartError(res.message ?? "Could not add to cart");
      }
    },
    onError: (e) => setCartError(e instanceof Error ? e.message : "Could not add to cart"),
  });

  const unlockMutation = useMutation({
    mutationFn: (vars: { documentId: string; code: string }) =>
      portalPost<{ ok: boolean; message?: string }>("/catalog/unlock/code", {
        categoryDocumentId: vars.documentId,
        code: vars.code,
      }),
    onSuccess: (res) => {
      if (res.ok) {
        setUnlockTarget(null);
        setCode("");
        setCodeError(null);
        invalidate();
      } else {
        setCodeError(res.message ?? "Incorrect code");
      }
    },
    onError: (e) => setCodeError(e instanceof Error ? e.message : "Something went wrong"),
  });

  const openProduct = (p: CatalogProduct) => {
    setActive(p);
    setSelectedImage(0);
    setSelectedVariant(p.variants[0]?.documentId ?? null);
    setQty(1);
    setAdded(false);
    setCartError(null);
  };

  const selected = active?.variants.find((v) => v.documentId === selectedVariant) ?? null;
  const maxQty = selected ? Math.min(selected.available, 99) : 1;
  const previewPhoto =
    selected?.photo ?? active?.photos?.[selectedImage] ?? active?.photos?.[0] ?? null;

  return (
    <>
      <section className="pt-32 md:pt-40">
        <div className="container-x">
          <Reveal>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs uppercase tracking-[0.28em] text-brand font-medium mb-6">
                Collections
              </div>
              <Link to="/cart" className="btn-outline relative gap-2">
                <ShoppingBag className="h-4 w-4" />
                Cart
                {(data?.cartCount ?? 0) > 0 && (
                  <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-[11px] text-background">
                    {data?.cartCount}
                  </span>
                )}
              </Link>
            </div>
          </Reveal>
          <Reveal delay={100}>
            <h1 className="font-serif text-5xl md:text-7xl leading-[1.02]">
              Kids fashion, wholesale first.
            </h1>
          </Reveal>
        </div>
      </section>

      {data?.masterPassActive && (
        <div className="container-x mt-8">
          <div className="rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            ✅ Master Pass active — all categories are unlocked for you.
          </div>
        </div>
      )}

      <section className="mt-16 md:mt-10">
        <div className="container-x">
          <Reveal>
            <div className="rounded-xl bg-muted">
              <div className="flex items-center gap-1.5 p-1.5 overflow-x-auto flex-nowrap scrollbar-hide">
                {[{ documentId: "", title: "All" }, ...categories].map((c) => (
                  <Link
                    key={c.documentId}
                    to="/products"
                    search={{ category: c.documentId }}
                    resetScroll={false}
                    className={`rounded-lg px-5 py-2.5 text-sm font-medium transition-all duration-300 shrink-0 ${
                      category === c.documentId
                        ? "bg-background text-foreground shadow"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {c.title}
                  </Link>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="mt-10 md:mt-14">
        <div className="container-x grid grid-cols-2 md:grid-cols-3 gap-4 md:gap-8">
          {isLoading && <p className="text-muted-foreground col-span-full">Loading collection…</p>}
          {!isLoading && filtered.length === 0 && (
            <Reveal>
              <p className="text-muted-foreground col-span-full">
                No products in this category yet.
              </p>
            </Reveal>
          )}
          {filtered.map((p, i) => (
            <Reveal key={p.documentId} delay={i * 100}>
              <article className="group overflow-hidden rounded-2xl border border-border bg-white transition-shadow duration-500 hover:shadow-xl">
                <div className="relative aspect-[4/5] overflow-hidden rounded-t-2xl bg-secondary">
                  {productImage(p) && (
                    <img
                      src={productImage(p)}
                      alt={p.title}
                      className="h-full w-full object-cover transition-transform duration-[1200ms] group-hover:scale-105"
                      loading="lazy"
                    />
                  )}
                  {!p.unlocked && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/55 text-white backdrop-blur-[2px]">
                      <Lock className="h-6 w-6" />
                      <span className="text-xs font-medium">Locked</span>
                    </div>
                  )}
                </div>
                <div className="p-3 md:p-5">
                  {p.tagline && (
                    <div className="text-[0.6rem] tracking-[0.2em] text-brand uppercase md:text-xs">
                      {p.tagline}
                    </div>
                  )}
                  <h3 className="mt-1 font-serif text-sm md:text-xl">{p.title}</h3>
                  {p.price !== null && (
                    <p className="mt-1 text-sm text-muted-foreground">{formatPrice(p.price)}</p>
                  )}
                  <button
                    onClick={() => openProduct(p)}
                    className={`mt-3 w-full rounded-full py-2 text-center text-xs font-medium transition-colors md:text-sm ${
                      p.unlocked
                        ? "bg-foreground text-background hover:bg-brand"
                        : "border border-border hover:bg-accent"
                    }`}
                  >
                    {p.unlocked ? "Add to cart" : "Unlock to view"}
                  </button>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="mt-28">
        <div className="container-x">
          <SectionHeading eyebrow="Editorial" title="Photographed for the shop floor." />
          <div className="mt-14 grid md:grid-cols-3 gap-6">
            {[heroImg, images.editorial2, images.editorial3].map((src, i) => (
              <Reveal key={src} delay={i * 120}>
                <div className="zoom-img rounded-3xl overflow-hidden aspect-[4/5]">
                  <img
                    src={src}
                    alt="Editorial"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Quick view */}
      {active && (
        <div
          className="fixed inset-0 z-[70] bg-foreground/60 backdrop-blur-sm flex items-center justify-center p-4 animate-[fade-in_0.3s_ease-out]"
          onClick={() => setActive(null)}
        >
          <div
            className="bg-background rounded-3xl overflow-hidden max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl animate-[fade-up_0.4s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid md:grid-cols-2">
              <div className="aspect-square md:aspect-auto">
                {previewPhoto ? (
                  <img
                    src={mediaUrl(previewPhoto)}
                    alt={active.title}
                    className="w-full h-full object-cover"
                  />
                ) : null}
              </div>
              <div className="p-8 md:p-10 relative">
                <button
                  aria-label="Close"
                  onClick={() => setActive(null)}
                  className="absolute top-5 right-5 p-2 rounded-full border hover:bg-secondary"
                >
                  <X size={16} />
                </button>
                <div className="text-xs uppercase tracking-[0.2em] text-brand">
                  {active.tagline || "Premium Quality"}
                </div>
                <h3 className="mt-3 font-serif text-3xl md:text-4xl">{active.title}</h3>
                {active.price !== null && (
                  <p className="mt-2 font-medium">{formatPrice(active.price)}</p>
                )}
                <p className="mt-3 text-muted-foreground leading-relaxed">{active.subText}</p>
                {active.description && (
                  <div className="mt-4 text-sm text-muted-foreground whitespace-pre-line">
                    {active.description}
                  </div>
                )}

                {!active.unlocked ? (
                  <div className="mt-6 rounded-2xl border border-border bg-secondary/40 p-5 text-center">
                    <Lock className="mx-auto h-6 w-6 text-brand" />
                    <p className="mt-2 font-serif text-lg">This category is locked</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Ask our staff for the 4-digit code, or scan the QR they show you.
                    </p>
                    <button
                      onClick={() => {
                        setUnlockTarget(active);
                        setCode("");
                        setCodeError(null);
                      }}
                      className="btn-solid mt-4 w-full"
                    >
                      Enter unlock code
                    </button>
                  </div>
                ) : active.variants.length === 0 ? (
                  <p className="mt-6 rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
                    No colour/size options are set for this product yet.
                  </p>
                ) : (
                  <div className="mt-6">
                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Choose colour &amp; size
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {active.variants.map((v) => {
                        const soldOut = v.available <= 0;
                        const isSel = selectedVariant === v.documentId;
                        const thumb = v.photo ?? active.photos?.[0] ?? null;
                        return (
                          <button
                            key={v.documentId}
                            disabled={soldOut}
                            onClick={() => {
                              setSelectedVariant(v.documentId);
                              setQty(1);
                              setAdded(false);
                              setCartError(null);
                            }}
                            className={`overflow-hidden rounded-xl border text-xs transition ${
                              soldOut
                                ? "border-border opacity-40"
                                : isSel
                                  ? "border-brand ring-1 ring-brand"
                                  : "border-border hover:border-brand"
                            }`}
                          >
                            <div className="relative aspect-square bg-secondary">
                              {thumb ? (
                                <img
                                  src={mediaUrl(thumb)}
                                  alt={`${v.color} ${v.size}`}
                                  className="h-full w-full object-cover"
                                />
                              ) : null}
                              {soldOut && (
                                <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-[0.6rem] font-medium text-white">
                                  Sold out
                                </span>
                              )}
                            </div>
                            <div className={`p-2 text-left ${isSel ? "bg-brand/10" : ""}`}>
                              <p className="font-medium">
                                {v.color} · {v.size}
                              </p>
                              <p
                                className={`text-[0.65rem] ${soldOut ? "text-destructive" : "text-muted-foreground"}`}
                              >
                                {soldOut ? "Unavailable" : `${v.available} left`}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {selected && (
                      <div className="mt-4 flex items-center gap-3">
                        <div className="flex items-center rounded-full border border-border">
                          <button
                            onClick={() => setQty((q) => Math.max(1, q - 1))}
                            disabled={qty <= 1}
                            className="grid h-9 w-9 place-items-center rounded-full text-lg disabled:opacity-40"
                          >
                            −
                          </button>
                          <span className="w-8 text-center text-sm font-medium">{qty}</span>
                          <button
                            onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                            disabled={qty >= maxQty}
                            className="grid h-9 w-9 place-items-center rounded-full text-lg disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                        <button
                          onClick={() =>
                            addMutation.mutate({
                              variantDocumentId: selected.documentId,
                              quantity: qty,
                            })
                          }
                          disabled={addMutation.isPending || selected.available <= 0}
                          className={`flex-1 rounded-full py-3 text-sm font-medium transition-colors disabled:opacity-50 ${
                            added
                              ? "bg-emerald-600 text-white"
                              : "bg-foreground text-background hover:bg-brand"
                          }`}
                        >
                          {added
                            ? "Added to cart ✓"
                            : addMutation.isPending
                              ? "Adding…"
                              : `Add ${qty} to cart`}
                        </button>
                      </div>
                    )}
                    {cartError && <p className="mt-2 text-sm text-destructive">{cartError}</p>}
                    {added && (
                      <Link
                        to="/cart"
                        className="mt-3 inline-flex items-center gap-2 rounded-full bg-brand/10 px-4 py-2 text-sm font-medium text-brand"
                      >
                        <ShoppingBag className="h-4 w-4" /> Go to cart to confirm order →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline unlock */}
      {unlockTarget && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 p-4 sm:items-center"
          onClick={() => setUnlockTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-medium">Unlock “{unlockTarget.category?.title}”</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter the 4-digit code shown on the staff screen, or scan the QR they give you.
            </p>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
              inputMode="numeric"
              autoFocus
              placeholder="0000"
              className="mt-4 w-full rounded-xl border border-border bg-background px-4 py-3 text-center text-2xl tracking-[0.5em]"
            />
            {codeError && <p className="mt-2 text-sm text-destructive">{codeError}</p>}
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setUnlockTarget(null)}
                className="flex-1 rounded-full border border-border py-2.5 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                onClick={() =>
                  unlockTarget.category &&
                  unlockMutation.mutate({ documentId: unlockTarget.category.documentId, code })
                }
                disabled={code.length !== 4 || unlockMutation.isPending}
                className="flex-1 rounded-full bg-foreground py-2.5 text-sm font-medium text-background disabled:opacity-50"
              >
                {unlockMutation.isPending ? "Checking…" : "Unlock"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
