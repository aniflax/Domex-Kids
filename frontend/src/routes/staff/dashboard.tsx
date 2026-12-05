import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, PackageCheck, QrCode, Store, Users } from "lucide-react";
import { RequireRole } from "@/lib/auth";
import { portalGet, portalPost, type AppRole } from "@/lib/portal";
import { DashboardShell, OrderStatusBadge, StatCard } from "@/components/portal/DashboardShell";

const ROLES: AppRole[] = ["staff", "admin"];

type StaffCustomer = {
  sessionId: number;
  checkInAt: string;
  masterPassActive: boolean;
  masterPassExpiresAt: string | null;
  customer: { fullName: string | null; email: string; picture: string | null } | null;
  unlocked: { documentId: string | null; title: string | null }[];
  cart: { title: string; color: string; size: string; quantity: number }[];
  openOrders: number;
};

type Order = {
  documentId: string;
  status: string;
  requestedAt: string | null;
  totalItems: number;
  customer: { fullName: string | null; email: string } | null;
  items: { title: string; color: string; size: string; quantity: number }[];
};

type Tab = "orders" | "customers" | "codes";

export const Route = createFileRoute("/staff/dashboard")({
  head: () => ({ meta: [{ title: "Staff dashboard — DomexKids" }] }),
  component: () => (
    <RequireRole roles={ROLES} redirect="/staff/login">
      <StaffDashboard />
    </RequireRole>
  ),
});

function StaffDashboard() {
  const [tab, setTab] = useState<Tab>("orders");

  const ordersQuery = useQuery({
    queryKey: ["staff", "orders"],
    queryFn: () => portalGet<{ orders: Order[] }>("/staff/orders"),
    refetchInterval: 5000,
  });
  const customersQuery = useQuery({
    queryKey: ["staff", "customers"],
    queryFn: () => portalGet<{ customers: StaffCustomer[] }>("/staff/customers"),
    refetchInterval: 5000,
  });
  const categoriesQuery = useQuery({
    queryKey: ["staff", "categories"],
    queryFn: async () => {
      const res = await portalGet<{ data: { documentId: string; title: string }[] }>("/categories");
      return res.data ?? [];
    },
  });

  const orders = ordersQuery.data?.orders ?? [];
  const pending = orders.filter((o) => o.status === "requested").length;
  const liveCustomers = customersQuery.data?.customers ?? [];

  return (
    <DashboardShell
      eyebrow="Staff dashboard"
      title="Front desk"
      subtitle="Approve retailer orders, unlock categories, and share access codes."
      tabs={[
        { id: "orders", label: "Orders" },
        { id: "customers", label: "Customers" },
        { id: "codes", label: "Codes & QR" },
      ]}
      activeTab={tab}
      onTab={(id) => setTab(id as Tab)}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Pending approval" value={pending} hint="Orders waiting on you" />
        <StatCard label="Open orders" value={orders.length} hint="Requested → ready" />
        <StatCard label="Checked in" value={liveCustomers.length} hint="Customers in-store now" />
      </div>

      <div className="mt-8">
        {tab === "orders" && <OrdersTab orders={orders} />}
        {tab === "customers" && (
          <CustomersTab customers={liveCustomers} categories={categoriesQuery.data ?? []} />
        )}
        {tab === "codes" && <CodesTab categories={categoriesQuery.data ?? []} />}
      </div>
    </DashboardShell>
  );
}

function OrdersTab({ orders }: { orders: Order[] }) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["staff", "orders"] });
    queryClient.invalidateQueries({ queryKey: ["staff", "customers"] });
  };
  const approveMutation = useMutation({
    mutationFn: (documentId: string) => portalPost(`/staff/orders/${documentId}/approve`),
    onSuccess: invalidate,
  });
  const statusMutation = useMutation({
    mutationFn: (vars: { documentId: string; status: string }) =>
      portalPost(`/staff/orders/${vars.documentId}/status`, { status: vars.status }),
    onSuccess: invalidate,
  });
  const checkoutMutation = useMutation({
    mutationFn: (documentId: string) => portalPost(`/staff/orders/${documentId}/checkout`),
    onSuccess: invalidate,
  });

  if (orders.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
        No open orders right now.
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {orders.map((o) => (
        <article key={o.documentId} className="rounded-3xl border border-border bg-white p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-serif text-xl">
                {o.customer?.fullName ?? o.customer?.email ?? "Customer"}
              </p>
              <p className="text-xs text-muted-foreground">
                Order #{o.documentId.slice(0, 6)} ·{" "}
                {o.requestedAt ? new Date(o.requestedAt).toLocaleString() : "—"}
              </p>
            </div>
            <OrderStatusBadge status={o.status} />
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

          <div className="mt-4 flex flex-wrap gap-2">
            {o.status === "requested" && (
              <button
                onClick={() => approveMutation.mutate(o.documentId)}
                disabled={approveMutation.isPending}
                className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" /> Approve order
              </button>
            )}
            {o.status === "approved" && (
              <button
                onClick={() =>
                  statusMutation.mutate({ documentId: o.documentId, status: "picking" })
                }
                className="rounded-full border border-border px-5 py-2 text-sm font-medium"
              >
                Start picking
              </button>
            )}
            {(o.status === "picking" || o.status === "approved") && (
              <button
                onClick={() => statusMutation.mutate({ documentId: o.documentId, status: "ready" })}
                className="rounded-full border border-border px-5 py-2 text-sm font-medium"
              >
                Mark ready
              </button>
            )}
            {(o.status === "ready" || o.status === "picking") && (
              <button
                onClick={() => checkoutMutation.mutate(o.documentId)}
                className="inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background"
              >
                <PackageCheck className="h-4 w-4" /> Check out
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

function CustomersTab({
  customers,
  categories,
}: {
  customers: StaffCustomer[];
  categories: { documentId: string; title: string }[];
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["staff", "customers"] });
  const unlockMutation = useMutation({
    mutationFn: (vars: { sessionId: number; categoryDocumentId: string }) =>
      portalPost("/staff/unlock", vars),
    onSuccess: invalidate,
  });
  const masterMutation = useMutation({
    mutationFn: (sessionId: number) => portalPost("/staff/master-pass", { sessionId }),
    onSuccess: invalidate,
  });
  const releaseMutation = useMutation({
    mutationFn: (sessionId: number) => portalPost("/staff/master-pass/release", { sessionId }),
    onSuccess: invalidate,
  });

  if (customers.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
        No customers are checked in right now.
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {customers.map((c) => (
        <CustomerRow
          key={c.sessionId}
          customer={c}
          categories={categories}
          onUnlock={(categoryDocumentId) =>
            unlockMutation.mutate({ sessionId: c.sessionId, categoryDocumentId })
          }
          onMasterPass={() => masterMutation.mutate(c.sessionId)}
          onRelease={() => releaseMutation.mutate(c.sessionId)}
        />
      ))}
    </div>
  );
}

function MasterPassCountdown({ expiresAt }: { expiresAt: string | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return <span className="text-muted-foreground">expired</span>;
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return (
    <span className="font-medium text-emerald-700">
      {h > 0 ? `${h}h ` : ""}
      {m}m {String(s).padStart(2, "0")}s left
    </span>
  );
}

function CustomerRow({
  customer,
  categories,
  onUnlock,
  onMasterPass,
  onRelease,
}: {
  customer: StaffCustomer;
  categories: { documentId: string; title: string }[];
  onUnlock: (documentId: string) => void;
  onMasterPass: () => void;
  onRelease: () => void;
}) {
  const [selected, setSelected] = useState(categories[0]?.documentId ?? "");
  useEffect(() => {
    if (!selected && categories[0]) setSelected(categories[0].documentId);
  }, [categories, selected]);

  return (
    <div className="rounded-3xl border border-border bg-white p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center overflow-hidden rounded-full bg-muted">
            {customer.customer?.picture ? (
              <img src={customer.customer.picture} alt="" className="h-full w-full object-cover" />
            ) : (
              <Users className="h-5 w-5 text-brand" />
            )}
          </div>
          <div>
            <p className="font-medium">{customer.customer?.fullName ?? customer.customer?.email}</p>
            <p className="text-xs text-muted-foreground">
              {customer.customer?.email} · in since{" "}
              {new Date(customer.checkInAt).toLocaleTimeString()}
            </p>
          </div>
        </div>
        {customer.masterPassActive && (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
            Master Pass
          </span>
        )}
      </div>

      {customer.masterPassActive && (
        <div className="mt-3 flex items-center justify-between rounded-2xl bg-emerald-50 px-4 py-2 text-xs text-emerald-800">
          <span>Master Pass active</span>
          <MasterPassCountdown expiresAt={customer.masterPassExpiresAt} />
        </div>
      )}

      {(customer.unlocked.length > 0 || customer.cart.length > 0) && (
        <div className="mt-3 space-y-1 text-xs text-muted-foreground">
          {customer.unlocked.length > 0 && (
            <p>Unlocked: {customer.unlocked.map((u) => u.title).join(", ")}</p>
          )}
          {customer.cart.length > 0 && (
            <p>
              Cart:{" "}
              {customer.cart
                .map((i) => `${i.title} (${i.color}/${i.size}) ×${i.quantity}`)
                .join(", ")}
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="rounded-full border border-border bg-background px-3 py-1.5 text-sm"
        >
          {categories.map((c) => (
            <option key={c.documentId} value={c.documentId}>
              {c.title}
            </option>
          ))}
        </select>
        <button
          onClick={() => selected && onUnlock(selected)}
          className="rounded-full bg-foreground px-4 py-1.5 text-sm font-medium text-background"
        >
          Unlock category
        </button>
        {customer.masterPassActive ? (
          <button
            onClick={onRelease}
            className="inline-flex items-center gap-1 rounded-full border border-destructive/40 px-4 py-1.5 text-sm font-medium text-destructive hover:bg-destructive/5"
          >
            Reclaim Master Pass
          </button>
        ) : (
          <button
            onClick={onMasterPass}
            className="rounded-full border border-border px-4 py-1.5 text-sm font-medium"
          >
            Give Master Pass (2h)
          </button>
        )}
      </div>
    </div>
  );
}

function CodesTab({ categories }: { categories: { documentId: string; title: string }[] }) {
  if (categories.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
        No categories yet.
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {categories.map((c) => (
        <CategoryCodeCard key={c.documentId} category={c} />
      ))}
    </div>
  );
}

function CategoryCodeCard({ category }: { category: { documentId: string; title: string } }) {
  const [qr, setQr] = useState<string | null>(null);
  const { data } = useQuery({
    queryKey: ["staff", "code", category.documentId],
    queryFn: () =>
      portalGet<{ code: string; qrUrl: string; version: number }>(
        `/staff/access/${category.documentId}/code`,
      ),
    refetchInterval: 8000,
  });

  useEffect(() => {
    if (data?.qrUrl) {
      QRCode.toDataURL(data.qrUrl, { width: 180, margin: 1 })
        .then(setQr)
        .catch(() => setQr(null));
    }
  }, [data?.qrUrl]);

  return (
    <div className="rounded-3xl border border-border bg-white p-6 text-center">
      <div className="inline-flex items-center gap-2 text-xs uppercase tracking-wide text-brand">
        <Store className="h-4 w-4" /> {category.title}
      </div>
      <p className="mt-3 font-display text-5xl tracking-[0.3em] text-foreground">
        {data?.code ?? "····"}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Share with the customer — it changes the moment it's used.
      </p>
      {qr ? (
        <img src={qr} alt="QR code" className="mx-auto mt-4 rounded-lg" />
      ) : (
        <div className="mx-auto mt-4 grid h-[180px] w-[180px] place-items-center rounded-lg bg-muted">
          <QrCode className="h-8 w-8 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
