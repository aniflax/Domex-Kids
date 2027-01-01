import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Check, Copy, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { RequireRole } from "@/lib/auth";
import {
  portalGet,
  portalPost,
  portalPatch,
  portalDelete,
  portalUpload,
  type AppRole,
} from "@/lib/portal";
import { DashboardShell } from "@/components/portal/DashboardShell";

const ROLES: AppRole[] = ["admin"];

type Category = {
  documentId: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  showOnHomepage: boolean;
  published: boolean;
  productCount: number;
};

type Subcategory = {
  documentId: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  categoryDocumentId: string | null;
  categoryTitle: string | null;
  published: boolean;
};

type ApiVariant = {
  documentId: string;
  color: string;
  size: string;
  sku: string | null;
  photoUrl: string | null;
  stock: number;
  reserved: number;
};

type Product = {
  documentId: string;
  title: string;
  tagline: string | null;
  subText: string | null;
  description: string | null;
  price: number | null;
  showOnHomepage: boolean;
  published: boolean;
  categoryDocumentId: string | null;
  categoryTitle: string | null;
  subcategoryDocumentId: string | null;
  subcategoryTitle: string | null;
  photos: { id: number; url: string }[];
  variants: ApiVariant[];
  createdAt: string;
};

type Video = {
  documentId: string;
  title: string;
  videoUrl: string;
  platform: string;
  videoId: string;
  published: boolean;
  sortOrder: number;
};

type MediaItem = {
  key: string;
  url: string;
  size: number;
  uploaded: string | null;
};

type Tab = "products" | "categories" | "subcategories" | "videos" | "media";

export const Route = createFileRoute("/staff/catalog")({
  head: () => ({ meta: [{ title: "Catalog manager — DomexKids" }] }),
  component: () => (
    <RequireRole roles={ROLES} redirect="/staff/login">
      <CatalogAdmin />
    </RequireRole>
  ),
});

function CatalogAdmin() {
  const [tab, setTab] = useState<Tab>("products");
  return (
    <DashboardShell
      admin
      eyebrow="Admin"
      title="Catalog manager"
      subtitle="Add and edit products, variants, photos, categories and videos."
      tabs={[
        { id: "products", label: "Products" },
        { id: "categories", label: "Categories" },
        { id: "subcategories", label: "Sub-categories" },
        { id: "videos", label: "Videos" },
        { id: "media", label: "Media" },
      ]}
      activeTab={tab}
      onTab={(id) => setTab(id as Tab)}
    >
      {tab === "products" && <ProductsTab />}
      {tab === "categories" && <CategoriesTab />}
      {tab === "subcategories" && <SubcategoriesTab />}
      {tab === "videos" && <VideosTab />}
      {tab === "media" && <MediaTab />}
    </DashboardShell>
  );
}

// ---------------------------------------------------------------------------
// Shared UI helpers
// ---------------------------------------------------------------------------

const inputCls =
  "w-full rounded-xl border border-border bg-white px-3 py-2 text-sm outline-none focus:border-brand";
const btnPrimary =
  "inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background transition-colors hover:bg-brand disabled:opacity-50";
const btnOutline =
  "inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-secondary disabled:opacity-50";
const btnDanger =
  "inline-flex items-center gap-1.5 rounded-full border border-destructive/30 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-brand"
      />
      {label}
    </label>
  );
}

function UploadButton({
  onUrl,
  multiple,
  label = "Upload image",
}: {
  onUrl: (url: string) => void;
  multiple?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className={btnOutline}
      >
        <Upload className="h-3.5 w-3.5" />
        {busy ? "Uploading…" : label}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple={multiple}
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          if (!files.length) return;
          setBusy(true);
          try {
            for (const f of files) {
              const res = await portalUpload<{ url: string }>("/admin/upload", f);
              onUrl(res.url);
            }
          } catch (err) {
            alert(err instanceof Error ? err.message : "Upload failed");
          } finally {
            setBusy(false);
            if (inputRef.current) inputRef.current.value = "";
          }
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

type VariantDraft = {
  documentId?: string;
  color: string;
  size: string;
  sku: string;
  photoUrl: string;
  stock: string;
  reserved: string;
};

type ProductDraft = {
  documentId?: string;
  title: string;
  tagline: string;
  subText: string;
  description: string;
  price: string;
  showOnHomepage: boolean;
  published: boolean;
  categoryDocumentId: string;
  subcategoryDocumentId: string;
  photos: string[];
  variants: VariantDraft[];
};

function emptyProduct(): ProductDraft {
  return {
    title: "",
    tagline: "",
    subText: "",
    description: "",
    price: "",
    showOnHomepage: true,
    published: true,
    categoryDocumentId: "",
    subcategoryDocumentId: "",
    photos: [],
    variants: [],
  };
}

function productToDraft(p: Product): ProductDraft {
  return {
    documentId: p.documentId,
    title: p.title,
    tagline: p.tagline ?? "",
    subText: p.subText ?? "",
    description: p.description ?? "",
    price: p.price === null || p.price === undefined ? "" : String(p.price),
    showOnHomepage: p.showOnHomepage,
    published: p.published,
    categoryDocumentId: p.categoryDocumentId ?? "",
    subcategoryDocumentId: p.subcategoryDocumentId ?? "",
    photos: p.photos.map((ph) => ph.url),
    variants: p.variants.map((v) => ({
      documentId: v.documentId,
      color: v.color,
      size: v.size,
      sku: v.sku ?? "",
      photoUrl: v.photoUrl ?? "",
      stock: String(v.stock ?? 0),
      reserved: String(v.reserved ?? 0),
    })),
  };
}

function ProductsTab() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<ProductDraft | null>(null);

  const productsQuery = useQuery({
    queryKey: ["admin", "products"],
    queryFn: () => portalGet<{ products: Product[] }>("/admin/products"),
  });
  const categoriesQuery = useQuery({
    queryKey: ["admin", "categories"],
    queryFn: () => portalGet<{ categories: Category[] }>("/admin/categories"),
  });
  const subcategoriesQuery = useQuery({
    queryKey: ["admin", "subcategories"],
    queryFn: () => portalGet<{ subcategories: Subcategory[] }>("/admin/subcategories"),
  });

  const del = useMutation({
    mutationFn: (documentId: string) => portalDelete(`/admin/products/${documentId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["catalog"] });
    },
    onError: (e) => alert(e instanceof Error ? e.message : "Delete failed"),
  });

  const products = productsQuery.data?.products ?? [];
  const categories = categoriesQuery.data?.categories ?? [];
  const subcategories = subcategoriesQuery.data?.subcategories ?? [];

  if (draft) {
    return (
      <ProductEditor
        initial={draft}
        categories={categories}
        subcategories={subcategories}
        onDone={() => setDraft(null)}
      />
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{products.length} products</p>
        <button className={btnPrimary} onClick={() => setDraft(emptyProduct())}>
          <Plus className="h-4 w-4" /> Add product
        </button>
      </div>

      {productsQuery.isLoading && (
        <p className="mt-8 text-sm text-muted-foreground">Loading products…</p>
      )}
      {!productsQuery.isLoading && products.length === 0 && (
        <div className="mt-8 rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
          No products yet. Click “Add product” to create your first one.
        </div>
      )}

      <div className="mt-4 space-y-3">
        {products.map((p) => (
          <div
            key={p.documentId}
            className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-white p-4"
          >
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-secondary">
              {p.photos[0] && (
                <img src={p.photos[0].url} alt="" className="h-full w-full object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{p.title}</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    p.published
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  {p.published ? "Published" : "Draft"}
                </span>
                {p.showOnHomepage && (
                  <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                    Homepage
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {p.categoryTitle || "No category"}
                {p.price !== null ? ` · ₹${Number(p.price).toLocaleString("en-IN")}` : ""}
                {` · ${p.photos.length} photo${p.photos.length === 1 ? "" : "s"}`}
                {` · ${p.variants.length} variant${p.variants.length === 1 ? "" : "s"}`}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button className={btnOutline} onClick={() => setDraft(productToDraft(p))}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
              <button
                className={btnDanger}
                disabled={del.isPending}
                onClick={() => {
                  if (confirm(`Delete product “${p.title}”? This cannot be undone.`)) {
                    del.mutate(p.documentId);
                  }
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProductEditor({
  initial,
  categories,
  subcategories,
  onDone,
}: {
  initial: ProductDraft;
  categories: Category[];
  subcategories: Subcategory[];
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [d, setD] = useState<ProductDraft>(initial);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) =>
    setD((prev) => ({ ...prev, [key]: value }));

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        title: d.title.trim(),
        tagline: d.tagline.trim() || null,
        subText: d.subText.trim() || null,
        description: d.description || null,
        price: d.price.trim() === "" ? null : Number(d.price),
        showOnHomepage: d.showOnHomepage,
        published: d.published,
        categoryDocumentId: d.categoryDocumentId || null,
        subcategoryDocumentId: d.subcategoryDocumentId || null,
        photos: d.photos,
        variants: d.variants
          .map((v) => ({
            documentId: v.documentId,
            color: v.color.trim(),
            size: v.size.trim(),
            sku: v.sku.trim() || null,
            photoUrl: v.photoUrl || null,
            stock: Number(v.stock) || 0,
            reserved: Number(v.reserved) || 0,
          }))
          .filter((v) => v.color && v.size),
      };
      if (d.documentId) {
        return portalPatch(`/admin/products/${d.documentId}`, payload);
      }
      return portalPost("/admin/products", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["catalog"] });
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Save failed"),
  });

  const filteredSubs = d.categoryDocumentId
    ? subcategories.filter((s) => s.categoryDocumentId === d.categoryDocumentId)
    : subcategories;

  const updateVariant = (idx: number, patch: Partial<VariantDraft>) =>
    setD((prev) => ({
      ...prev,
      variants: prev.variants.map((v, i) => (i === idx ? { ...v, ...patch } : v)),
    }));

  return (
    <div className="rounded-3xl border border-border bg-white p-5 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl">
          {d.documentId ? "Edit product" : "New product"}
        </h2>
        <button className={btnOutline} onClick={onDone}>
          <X className="h-4 w-4" /> Back to list
        </button>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Field label="Title *">
          <input
            className={inputCls}
            value={d.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="e.g. Kids Tshirt"
          />
        </Field>
        <Field label="Tagline">
          <input
            className={inputCls}
            value={d.tagline}
            onChange={(e) => set("tagline", e.target.value)}
            placeholder="Short line shown above title"
          />
        </Field>
        <Field label="Price (₹)">
          <input
            type="number"
            min="0"
            step="0.01"
            className={inputCls}
            value={d.price}
            onChange={(e) => set("price", e.target.value)}
            placeholder="350"
          />
        </Field>
        <Field label="Category">
          <select
            className={inputCls}
            value={d.categoryDocumentId}
            onChange={(e) => set("categoryDocumentId", e.target.value)}
          >
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.documentId} value={c.documentId}>
                {c.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Sub-category">
          <select
            className={inputCls}
            value={d.subcategoryDocumentId}
            onChange={(e) => set("subcategoryDocumentId", e.target.value)}
          >
            <option value="">No sub-category</option>
            {filteredSubs.map((s) => (
              <option key={s.documentId} value={s.documentId}>
                {s.title}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex items-end gap-6 pb-2">
          <Toggle
            label="Show on homepage"
            checked={d.showOnHomepage}
            onChange={(v) => set("showOnHomepage", v)}
          />
          <Toggle
            label="Published"
            checked={d.published}
            onChange={(v) => set("published", v)}
          />
        </div>
      </div>

      <div className="mt-4 grid gap-4">
        <Field label="Sub text">
          <input
            className={inputCls}
            value={d.subText}
            onChange={(e) => set("subText", e.target.value)}
            placeholder="Short description line"
          />
        </Field>
        <Field label="Description">
          <textarea
            className={`${inputCls} min-h-24`}
            value={d.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>
      </div>

      {/* Photos */}
      <div className="mt-8 border-t border-border pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-medium">Photos</h3>
          <UploadButton
            multiple
            label="Upload photo(s)"
            onUrl={(url) => setD((prev) => ({ ...prev, photos: [...prev.photos, url] }))}
          />
        </div>
        {d.photos.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No photos yet.</p>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6">
            {d.photos.map((url, idx) => (
              <div key={`${url}-${idx}`} className="group relative aspect-square overflow-hidden rounded-xl border border-border bg-secondary">
                <img src={url} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() =>
                    setD((prev) => ({ ...prev, photos: prev.photos.filter((_, i) => i !== idx) }))
                  }
                  className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100"
                  aria-label="Remove photo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Variants */}
      <div className="mt-8 border-t border-border pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-medium">Variants (colour / size / stock)</h3>
          <button
            type="button"
            className={btnOutline}
            onClick={() =>
              setD((prev) => ({
                ...prev,
                variants: [
                  ...prev.variants,
                  { color: "", size: "", sku: "", photoUrl: "", stock: "0", reserved: "0" },
                ],
              }))
            }
          >
            <Plus className="h-4 w-4" /> Add variant
          </button>
        </div>

        {d.variants.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No variants yet. Add colour/size options with stock.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {d.variants.map((v, idx) => (
              <div
                key={v.documentId ?? idx}
                className="rounded-2xl border border-border p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-5">
                  <Field label="Colour *">
                    <input
                      className={inputCls}
                      value={v.color}
                      onChange={(e) => updateVariant(idx, { color: e.target.value })}
                      placeholder="Blue"
                    />
                  </Field>
                  <Field label="Size *">
                    <input
                      className={inputCls}
                      value={v.size}
                      onChange={(e) => updateVariant(idx, { size: e.target.value })}
                      placeholder="26"
                    />
                  </Field>
                  <Field label="SKU">
                    <input
                      className={inputCls}
                      value={v.sku}
                      onChange={(e) => updateVariant(idx, { sku: e.target.value })}
                    />
                  </Field>
                  <Field label="Stock">
                    <input
                      type="number"
                      min="0"
                      className={inputCls}
                      value={v.stock}
                      onChange={(e) => updateVariant(idx, { stock: e.target.value })}
                    />
                  </Field>
                  <Field label="Reserved">
                    <input
                      type="number"
                      min="0"
                      className={inputCls}
                      value={v.reserved}
                      onChange={(e) => updateVariant(idx, { reserved: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {v.photoUrl ? (
                    <div className="relative h-14 w-14 overflow-hidden rounded-lg border border-border bg-secondary">
                      <img src={v.photoUrl} alt="" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => updateVariant(idx, { photoUrl: "" })}
                        className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white"
                        aria-label="Remove variant photo"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">No photo</span>
                  )}
                  <UploadButton
                    label={v.photoUrl ? "Replace photo" : "Upload photo"}
                    onUrl={(url) => updateVariant(idx, { photoUrl: url })}
                  />
                  <button
                    type="button"
                    className={btnDanger}
                    onClick={() =>
                      setD((prev) => ({
                        ...prev,
                        variants: prev.variants.filter((_, i) => i !== idx),
                      }))
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove variant
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={btnPrimary}
          disabled={save.isPending || !d.title.trim()}
          onClick={() => {
            setError(null);
            save.mutate();
          }}
        >
          <Check className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save product"}
        </button>
        <button type="button" className={btnOutline} onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

type CategoryDraft = {
  documentId?: string;
  title: string;
  description: string;
  imageUrl: string;
  showOnHomepage: boolean;
  published: boolean;
};

function CategoriesTab() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const categoriesQuery = useQuery({
    queryKey: ["admin", "categories"],
    queryFn: () => portalGet<{ categories: Category[] }>("/admin/categories"),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["strapi"] });
  };

  const del = useMutation({
    mutationFn: (documentId: string) => portalDelete(`/admin/categories/${documentId}`),
    onSuccess: invalidate,
    onError: (e) => alert(e instanceof Error ? e.message : "Delete failed"),
  });

  const save = useMutation({
    mutationFn: (d: CategoryDraft) => {
      const payload = {
        title: d.title.trim(),
        description: d.description.trim() || null,
        imageUrl: d.imageUrl || null,
        showOnHomepage: d.showOnHomepage,
        published: d.published,
      };
      if (d.documentId) return portalPatch(`/admin/categories/${d.documentId}`, payload);
      return portalPost("/admin/categories", payload);
    },
    onSuccess: () => {
      invalidate();
      setDraft(null);
    },
    onError: (e) => alert(e instanceof Error ? e.message : "Save failed"),
  });

  const categories = categoriesQuery.data?.categories ?? [];

  if (draft) {
    return (
      <div className="rounded-3xl border border-border bg-white p-5 md:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-2xl">
            {draft.documentId ? "Edit category" : "New category"}
          </h2>
          <button className={btnOutline} onClick={() => setDraft(null)}>
            <X className="h-4 w-4" /> Back
          </button>
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Field label="Title *">
            <input
              className={inputCls}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </Field>
          <Field label="Image">
            <div className="flex flex-wrap items-center gap-3">
              {draft.imageUrl ? (
                <div className="relative h-14 w-14 overflow-hidden rounded-lg border border-border bg-secondary">
                  <img src={draft.imageUrl} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, imageUrl: "" })}
                    className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">No image</span>
              )}
              <UploadButton onUrl={(url) => setDraft({ ...draft, imageUrl: url })} />
            </div>
          </Field>
          <div className="md:col-span-2">
            <Field label="Description">
              <textarea
                className={`${inputCls} min-h-20`}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex items-center gap-6">
            <Toggle
              label="Show on homepage"
              checked={draft.showOnHomepage}
              onChange={(v) => setDraft({ ...draft, showOnHomepage: v })}
            />
            <Toggle
              label="Published"
              checked={draft.published}
              onChange={(v) => setDraft({ ...draft, published: v })}
            />
          </div>
        </div>
        <div className="mt-6 flex gap-3">
          <button
            className={btnPrimary}
            disabled={save.isPending || !draft.title.trim()}
            onClick={() => save.mutate(draft)}
          >
            <Check className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save category"}
          </button>
          <button className={btnOutline} onClick={() => setDraft(null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{categories.length} categories</p>
        <button
          className={btnPrimary}
          onClick={() =>
            setDraft({
              title: "",
              description: "",
              imageUrl: "",
              showOnHomepage: true,
              published: true,
            })
          }
        >
          <Plus className="h-4 w-4" /> Add category
        </button>
      </div>
      <div className="mt-4 space-y-3">
        {categories.map((c) => (
          <div
            key={c.documentId}
            className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-white p-4"
          >
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-secondary">
              {c.imageUrl && (
                <img src={c.imageUrl} alt="" className="h-full w-full object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{c.title}</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    c.published
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  {c.published ? "Published" : "Draft"}
                </span>
                {c.showOnHomepage && (
                  <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                    Homepage
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {c.description || "No description"} · {c.productCount} products
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                className={btnOutline}
                onClick={() =>
                  setDraft({
                    documentId: c.documentId,
                    title: c.title,
                    description: c.description ?? "",
                    imageUrl: c.imageUrl ?? "",
                    showOnHomepage: c.showOnHomepage,
                    published: c.published,
                  })
                }
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
              <button
                className={btnDanger}
                disabled={del.isPending}
                onClick={() => {
                  if (confirm(`Delete category “${c.title}”?`)) del.mutate(c.documentId);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            </div>
          </div>
        ))}
        {!categoriesQuery.isLoading && categories.length === 0 && (
          <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
            No categories yet.
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-categories
// ---------------------------------------------------------------------------

type SubDraft = {
  documentId?: string;
  title: string;
  description: string;
  imageUrl: string;
  categoryDocumentId: string;
  published: boolean;
};

function SubcategoriesTab() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<SubDraft | null>(null);
  const subcategoriesQuery = useQuery({
    queryKey: ["admin", "subcategories"],
    queryFn: () => portalGet<{ subcategories: Subcategory[] }>("/admin/subcategories"),
  });
  const categoriesQuery = useQuery({
    queryKey: ["admin", "categories"],
    queryFn: () => portalGet<{ categories: Category[] }>("/admin/categories"),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin"] });

  const del = useMutation({
    mutationFn: (documentId: string) => portalDelete(`/admin/subcategories/${documentId}`),
    onSuccess: invalidate,
    onError: (e) => alert(e instanceof Error ? e.message : "Delete failed"),
  });

  const save = useMutation({
    mutationFn: (d: SubDraft) => {
      const payload = {
        title: d.title.trim(),
        description: d.description.trim() || null,
        imageUrl: d.imageUrl || null,
        categoryDocumentId: d.categoryDocumentId || null,
        published: d.published,
      };
      if (d.documentId) return portalPatch(`/admin/subcategories/${d.documentId}`, payload);
      return portalPost("/admin/subcategories", payload);
    },
    onSuccess: () => {
      invalidate();
      setDraft(null);
    },
    onError: (e) => alert(e instanceof Error ? e.message : "Save failed"),
  });

  const subcategories = subcategoriesQuery.data?.subcategories ?? [];
  const categories = categoriesQuery.data?.categories ?? [];

  if (draft) {
    return (
      <div className="rounded-3xl border border-border bg-white p-5 md:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-2xl">
            {draft.documentId ? "Edit sub-category" : "New sub-category"}
          </h2>
          <button className={btnOutline} onClick={() => setDraft(null)}>
            <X className="h-4 w-4" /> Back
          </button>
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Field label="Title *">
            <input
              className={inputCls}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </Field>
          <Field label="Parent category">
            <select
              className={inputCls}
              value={draft.categoryDocumentId}
              onChange={(e) => setDraft({ ...draft, categoryDocumentId: e.target.value })}
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.documentId} value={c.documentId}>
                  {c.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Image">
            <div className="flex flex-wrap items-center gap-3">
              {draft.imageUrl ? (
                <div className="relative h-14 w-14 overflow-hidden rounded-lg border border-border bg-secondary">
                  <img src={draft.imageUrl} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, imageUrl: "" })}
                    className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">No image</span>
              )}
              <UploadButton onUrl={(url) => setDraft({ ...draft, imageUrl: url })} />
            </div>
          </Field>
          <div className="md:col-span-2">
            <Field label="Description">
              <textarea
                className={`${inputCls} min-h-20`}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
            </Field>
          </div>
          <Toggle
            label="Published"
            checked={draft.published}
            onChange={(v) => setDraft({ ...draft, published: v })}
          />
        </div>
        <div className="mt-6 flex gap-3">
          <button
            className={btnPrimary}
            disabled={save.isPending || !draft.title.trim()}
            onClick={() => save.mutate(draft)}
          >
            <Check className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save sub-category"}
          </button>
          <button className={btnOutline} onClick={() => setDraft(null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{subcategories.length} sub-categories</p>
        <button
          className={btnPrimary}
          onClick={() =>
            setDraft({
              title: "",
              description: "",
              imageUrl: "",
              categoryDocumentId: "",
              published: true,
            })
          }
        >
          <Plus className="h-4 w-4" /> Add sub-category
        </button>
      </div>
      <div className="mt-4 space-y-3">
        {subcategories.map((s) => (
          <div
            key={s.documentId}
            className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-white p-4"
          >
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-secondary">
              {s.imageUrl && <img src={s.imageUrl} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{s.title}</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    s.published
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  {s.published ? "Published" : "Draft"}
                </span>
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {s.categoryTitle ? `In ${s.categoryTitle}` : "No parent category"}
                {s.description ? ` · ${s.description}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                className={btnOutline}
                onClick={() =>
                  setDraft({
                    documentId: s.documentId,
                    title: s.title,
                    description: s.description ?? "",
                    imageUrl: s.imageUrl ?? "",
                    categoryDocumentId: s.categoryDocumentId ?? "",
                    published: s.published,
                  })
                }
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
              <button
                className={btnDanger}
                disabled={del.isPending}
                onClick={() => {
                  if (confirm(`Delete sub-category “${s.title}”?`)) del.mutate(s.documentId);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            </div>
          </div>
        ))}
        {!subcategoriesQuery.isLoading && subcategories.length === 0 && (
          <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
            No sub-categories yet.
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Videos
// ---------------------------------------------------------------------------

type VideoDraft = {
  documentId?: string;
  title: string;
  videoUrl: string;
  published: boolean;
  sortOrder: string;
};

function VideosTab() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<VideoDraft | null>(null);
  const videosQuery = useQuery({
    queryKey: ["admin", "videos"],
    queryFn: () => portalGet<{ videos: Video[] }>("/admin/videos"),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["strapi"] });
  };

  const del = useMutation({
    mutationFn: (documentId: string) => portalDelete(`/admin/videos/${documentId}`),
    onSuccess: invalidate,
    onError: (e) => alert(e instanceof Error ? e.message : "Delete failed"),
  });

  const save = useMutation({
    mutationFn: (d: VideoDraft) => {
      const payload = {
        title: d.title.trim(),
        videoUrl: d.videoUrl.trim(),
        published: d.published,
        sortOrder: Number(d.sortOrder) || 0,
      };
      if (d.documentId) return portalPatch(`/admin/videos/${d.documentId}`, payload);
      return portalPost("/admin/videos", payload);
    },
    onSuccess: () => {
      invalidate();
      setDraft(null);
    },
    onError: (e) => alert(e instanceof Error ? e.message : "Save failed"),
  });

  const videos = videosQuery.data?.videos ?? [];

  if (draft) {
    return (
      <div className="rounded-3xl border border-border bg-white p-5 md:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-2xl">{draft.documentId ? "Edit video" : "New video"}</h2>
          <button className={btnOutline} onClick={() => setDraft(null)}>
            <X className="h-4 w-4" /> Back
          </button>
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Field label="Title *">
            <input
              className={inputCls}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </Field>
          <Field label="Video URL *" hint="YouTube or Instagram reel link">
            <input
              className={inputCls}
              value={draft.videoUrl}
              onChange={(e) => setDraft({ ...draft, videoUrl: e.target.value })}
              placeholder="https://youtu.be/… or https://www.instagram.com/reel/…"
            />
          </Field>
          <Field label="Sort order">
            <input
              type="number"
              className={inputCls}
              value={draft.sortOrder}
              onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })}
            />
          </Field>
          <div className="flex items-end pb-2">
            <Toggle
              label="Published"
              checked={draft.published}
              onChange={(v) => setDraft({ ...draft, published: v })}
            />
          </div>
        </div>
        <div className="mt-6 flex gap-3">
          <button
            className={btnPrimary}
            disabled={save.isPending || !draft.title.trim() || !draft.videoUrl.trim()}
            onClick={() => save.mutate(draft)}
          >
            <Check className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save video"}
          </button>
          <button className={btnOutline} onClick={() => setDraft(null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{videos.length} videos</p>
        <button
          className={btnPrimary}
          onClick={() =>
            setDraft({ title: "", videoUrl: "", published: true, sortOrder: "0" })
          }
        >
          <Plus className="h-4 w-4" /> Add video
        </button>
      </div>
      <div className="mt-4 space-y-3">
        {videos.map((v) => (
          <div
            key={v.documentId}
            className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-white p-4"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{v.title}</span>
                <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] capitalize text-muted-foreground">
                  {v.platform}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    v.published
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  {v.published ? "Published" : "Draft"}
                </span>
              </div>
              <div className="mt-0.5 truncate text-xs text-muted-foreground">{v.videoUrl}</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                className={btnOutline}
                onClick={() =>
                  setDraft({
                    documentId: v.documentId,
                    title: v.title,
                    videoUrl: v.videoUrl,
                    published: v.published,
                    sortOrder: String(v.sortOrder ?? 0),
                  })
                }
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
              <button
                className={btnDanger}
                disabled={del.isPending}
                onClick={() => {
                  if (confirm(`Delete video “${v.title}”?`)) del.mutate(v.documentId);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            </div>
          </div>
        ))}
        {!videosQuery.isLoading && videos.length === 0 && (
          <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
            No videos yet.
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Media library
// ---------------------------------------------------------------------------

function MediaTab() {
  const qc = useQueryClient();
  const [copied, setCopied] = useState<string | null>(null);
  const mediaQuery = useQuery({
    queryKey: ["admin", "media"],
    queryFn: () => portalGet<{ items: MediaItem[] }>("/admin/media"),
  });

  const del = useMutation({
    mutationFn: (key: string) =>
      portalDelete(`/admin/media?key=${encodeURIComponent(key)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "media"] }),
    onError: (e) => alert(e instanceof Error ? e.message : "Delete failed"),
  });

  const items = mediaQuery.data?.items ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{items.length} files in storage</p>
        <UploadButton
          multiple
          label="Upload new image(s)"
          onUrl={() => qc.invalidateQueries({ queryKey: ["admin", "media"] })}
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {items.map((m) => (
          <div key={m.key} className="overflow-hidden rounded-2xl border border-border bg-white">
            <div className="aspect-square bg-secondary">
              <img src={m.url} alt="" className="h-full w-full object-cover" loading="lazy" />
            </div>
            <div className="p-2.5">
              <div className="truncate text-xs font-medium" title={m.key}>
                {m.key}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {(m.size / 1024).toFixed(0)} KB
                {m.uploaded ? ` · ${new Date(m.uploaded).toLocaleDateString()}` : ""}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(m.url);
                    setCopied(m.key);
                    setTimeout(() => setCopied((c) => (c === m.key ? null : c)), 1500);
                  }}
                >
                  {copied === m.key ? (
                    <>
                      <Check className="h-3 w-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy URL
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full border border-destructive/30 px-2.5 py-1 text-[11px] font-medium text-destructive hover:bg-destructive/10"
                  onClick={() => {
                    if (confirm(`Delete file ${m.key} from storage?`)) del.mutate(m.key);
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {mediaQuery.isLoading && (
        <p className="mt-8 text-sm text-muted-foreground">Loading media…</p>
      )}
      {!mediaQuery.isLoading && items.length === 0 && (
        <div className="mt-8 rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
          No media files yet.
        </div>
      )}
    </div>
  );
}
