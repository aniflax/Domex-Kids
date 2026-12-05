import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Lock, X } from "lucide-react";
import { Reveal } from "@/components/site/Reveal";
import { SectionHeading } from "@/components/site/SectionHeading";
import { images, site } from "@/lib/site-config";
import { fetchAllCategories, fetchAllProducts } from "@/lib/strapi";
import { portalGet, portalPost, formatPrice } from "@/lib/portal";
import { RequireRole, useAuth } from "@/lib/auth";
import type { AppRole } from "@/lib/portal";
import type { Product, Category } from "@/lib/strapi-types";
import heroImg from "../assets/hero.jpg";

const ROLES: AppRole[] = ["customer", "staff", "admin"];

type CatalogHome = {
  masterPassActive: boolean;
  cartCount: number;
  categories: { documentId: string; title: string; unlocked: boolean }[];
};

export const Route = createFileRoute("/products")({
  validateSearch: (search: Record<string, unknown>): { category?: string } => ({
    category: search.category ? String(search.category) : undefined,
  }),
  loader: async () => {
    const [cats, allProducts] = await Promise.all([
      fetchAllCategories().catch(() => [] as Category[]),
      fetchAllProducts().catch(() => [] as Product[]),
    ]);
    return { cats, allProducts };
  },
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

function Products() {
  const { category } = Route.useSearch();
  const { cats, allProducts } = Route.useLoaderData();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Product | null>(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [unlockTarget, setUnlockTarget] = useState<Category | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);

  const filtered = !category
    ? allProducts
    : allProducts.filter((p) => p.categoryDocumentId === category);

  const catalogQuery = useQuery({
    queryKey: ["catalog", "home"],
    queryFn: () => portalGet<CatalogHome>("/catalog/home"),
    enabled: Boolean(user),
    refetchInterval: 10000,
  });

  const access = useMemo(() => {
    const data = catalogQuery.data;
    const byDoc = new Map<string, { unlocked: boolean }>();
    for (const c of data?.categories ?? []) {
      byDoc.set(c.documentId, { unlocked: c.unlocked });
    }
    return {
      byDoc,
      masterPassActive: data?.masterPassActive ?? false,
      cartCount: data?.cartCount ?? 0,
    };
  }, [catalogQuery.data]);

  const activeCategory = active
    ? cats.find((c) => c.documentId === active.categoryDocumentId)
    : null;
  const activeAccess = activeCategory ? access.byDoc.get(activeCategory.documentId) : undefined;
  const isUnlocked = access.masterPassActive || !activeCategory || Boolean(activeAccess?.unlocked);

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
        queryClient.invalidateQueries({ queryKey: ["catalog", "home"] });
        setTimeout(() => setAdded(false), 2000);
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
        queryClient.invalidateQueries({ queryKey: ["catalog", "home"] });
      } else {
        setCodeError(res.message ?? "Incorrect code");
      }
    },
    onError: (e) => setCodeError(e instanceof Error ? e.message : "Something went wrong"),
  });

  return (
    <>
      <section className="pt-32 md:pt-40">
        <div className="container-x">
          <Reveal>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs uppercase tracking-[0.28em] text-brand font-medium mb-6">
                Collections
              </div>
              <Link to="/cart" className="btn-outline relative">
                Cart
                {access.cartCount > 0 && (
                  <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-[11px] text-background">
                    {access.cartCount}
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

      {access.masterPassActive && (
        <div className="container-x mt-8">
          <div className="rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            ✅ Master Pass active — all categories are unlocked for you.
          </div>
        </div>
      )}

      {/* Segmented control */}
      <section className="mt-16 md:mt-10">
        <div className="container-x">
          <Reveal>
            <div className="rounded-xl bg-muted">
              <div
                ref={scrollRef}
                className="flex items-center gap-1.5 p-1.5 overflow-x-auto flex-nowrap scrollbar-hide"
              >
                {[{ documentId: "", name: "All" }, ...cats].map((c) => (
                  <button
                    key={c.documentId}
                    onClick={(e) => {
                      navigate({
                        to: "/products",
                        search: { category: c.documentId },
                        resetScroll: false,
                      });
                      e.currentTarget.scrollIntoView({
                        behavior: "smooth",
                        inline: "start",
                        block: "nearest",
                      });
                    }}
                    className={`rounded-lg px-5 py-2.5 text-sm font-medium transition-all duration-300 shrink-0 ${
                      category === c.documentId
                        ? "bg-background text-foreground shadow"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="mt-10 md:mt-14">
        <div className="container-x grid grid-cols-2 md:grid-cols-3 gap-4 md:gap-8">
          {filtered.length === 0 ? (
            <Reveal>
              <p className="text-muted-foreground col-span-full">
                No products in this category yet.
              </p>
            </Reveal>
          ) : (
            filtered.map((p, i) => (
              <Reveal key={p.id} delay={i * 100}>
                <article className="group rounded-2xl border border-border bg-white p-3 transition-shadow duration-500 hover:shadow-xl md:p-6">
                  <div className="aspect-[4/5] overflow-hidden rounded-xl bg-secondary">
                    <img
                      src={p.image}
                      alt={p.name}
                      className="h-full w-full object-cover transition-transform duration-[1200ms] group-hover:scale-105"
                      loading="lazy"
                    />
                  </div>
                  <div className="mt-2 md:mt-6">
                    {p.description && (
                      <div className="text-[0.6rem] tracking-[0.2em] text-brand uppercase md:text-xs">
                        {p.description.split("\n")[0].replace(/^·\s*/, "")}
                      </div>
                    )}
                    <h3 className="mt-1 font-serif text-sm md:text-2xl">{p.name}</h3>
                    <p className="mt-1 hidden text-xs text-muted-foreground leading-relaxed md:mt-2 md:block md:text-sm">
                      {p.subText}
                    </p>
                    <button
                      onClick={() => {
                        setActive(p);
                        setSelectedImage(0);
                        setSelectedVariant(p.variants[0]?.documentId ?? null);
                        setQty(1);
                        setAdded(false);
                        setCartError(null);
                      }}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand link-underline cursor-pointer md:mt-5 md:text-sm md:gap-2"
                    >
                      Quick View
                    </button>
                  </div>
                </article>
              </Reveal>
            ))
          )}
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

      <section className="mt-28">
        <div className="container-x rounded-3xl bg-white border border-border p-10 md:p-14 text-center">
          <Reveal>
            <p className="font-serif text-3xl md:text-4xl max-w-2xl mx-auto">
              Wholesale only — pricing shared on inquiry.
            </p>
          </Reveal>
          <Reveal delay={100}>
            <p className="mt-4 text-muted-foreground">
              Contact us for line sheets, MOQs and current stock.
            </p>
          </Reveal>
        </div>
      </section>

      {/* Quick view */}
      {active && (
        <div
          className="fixed inset-0 z-[70] bg-foreground/60 backdrop-blur-sm flex items-center justify-center p-4 animate-[fade-in_0.3s_ease-out]"
          onClick={() => {
            setActive(null);
            setSelectedImage(0);
          }}
        >
          <div
            className="bg-background rounded-3xl overflow-hidden max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl animate-[fade-up_0.4s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid md:grid-cols-2">
              <div className="aspect-square md:aspect-auto">
                <img
                  src={active.gallery[selectedImage] || active.image}
                  alt={active.name}
                  className="w-full h-full object-cover transition-opacity duration-300"
                />
              </div>
              <div className="p-8 md:p-10 relative">
                <button
                  aria-label="Close"
                  onClick={() => {
                    setActive(null);
                    setSelectedImage(0);
                  }}
                  className="absolute top-5 right-5 p-2 rounded-full border hover:bg-secondary"
                >
                  <X size={16} />
                </button>
                <div className="text-xs uppercase tracking-[0.2em] text-brand">
                  {active.tagline || "Premium Quality"}
                </div>
                <h3 className="mt-3 font-serif text-3xl md:text-4xl">{active.name}</h3>
                <p className="mt-4 text-muted-foreground leading-relaxed">{active.subText}</p>
                {active.gallery.length > 0 && (
                  <div className="mt-6 grid grid-cols-3 gap-2">
                    {active.gallery.map((src, k) => (
                      <button
                        key={k}
                        onClick={() => setSelectedImage(k)}
                        className={`aspect-square rounded-xl overflow-hidden bg-secondary transition-all duration-200 ${
                          selectedImage === k
                            ? "ring-2 ring-brand ring-offset-2"
                            : "opacity-70 hover:opacity-100"
                        }`}
                      >
                        <img src={src} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
                {active.description && (
                  <div className="mt-6 text-sm text-muted-foreground whitespace-pre-line">
                    {active.description}
                  </div>
                )}

                {active.variants.length > 0 && (
                  <div className="mt-6">
                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Choose colour &amp; size
                    </div>
                    {!isUnlocked && activeCategory ? (
                      <button
                        onClick={() => {
                          setUnlockTarget(activeCategory);
                          setCode("");
                          setCodeError(null);
                        }}
                        className="mt-2 inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-medium hover:bg-accent"
                      >
                        <Lock className="h-4 w-4" /> Unlock category to view stock
                      </button>
                    ) : (
                      <>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {active.variants.map((v) => {
                            const soldOut = v.available <= 0;
                            const isSel = selectedVariant === v.documentId;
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
                                className={`flex flex-col items-start rounded-xl border px-3 py-2 text-xs transition ${
                                  soldOut
                                    ? "border-border opacity-40"
                                    : isSel
                                      ? "border-brand bg-brand/10 text-brand ring-1 ring-brand"
                                      : "border-border hover:bg-accent/10"
                                }`}
                              >
                                <span className="font-medium">
                                  {v.color} · {v.size}
                                </span>
                                <span
                                  className={soldOut ? "text-destructive" : "text-muted-foreground"}
                                >
                                  {soldOut ? "Sold out" : `${v.available} left`}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {(() => {
                          const sel = active.variants.find((v) => v.documentId === selectedVariant);
                          if (!sel) return null;
                          const max = Math.min(sel.available, 99);
                          return (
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
                                  onClick={() => setQty((q) => Math.min(max, q + 1))}
                                  disabled={qty >= max}
                                  className="grid h-9 w-9 place-items-center rounded-full text-lg disabled:opacity-40"
                                >
                                  +
                                </button>
                              </div>
                              <button
                                onClick={() =>
                                  addMutation.mutate({
                                    variantDocumentId: sel.documentId,
                                    quantity: qty,
                                  })
                                }
                                disabled={addMutation.isPending || sel.available <= 0}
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
                                    : "Add to cart"}
                              </button>
                            </div>
                          );
                        })()}

                        {cartError && <p className="mt-2 text-sm text-destructive">{cartError}</p>}
                        {added && (
                          <Link
                            to="/cart"
                            className="mt-2 inline-block text-xs font-medium text-brand underline underline-offset-2"
                          >
                            Go to cart to confirm your order →
                          </Link>
                        )}
                      </>
                    )}
                  </div>
                )}

                {active.price !== null && (
                  <p className="mt-4 font-medium">{formatPrice(active.price)}</p>
                )}

                {active.variants.length === 0 && (
                  <a
                    href={`https://wa.me/${site.whatsapp}?text=${encodeURIComponent(`Hii, I am Interested in ${active.tagline || "Premium Quality"} ${active.name} share more details`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-8 inline-flex items-center gap-2 rounded-full bg-foreground text-background px-5 py-3 text-sm font-medium hover:bg-brand transition-colors"
                  >
                    Enquire on WhatsApp
                  </a>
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
            <h2 className="text-lg font-medium">Unlock “{unlockTarget.name}”</h2>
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
                onClick={() => unlockMutation.mutate({ documentId: unlockTarget.documentId, code })}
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
