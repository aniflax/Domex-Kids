import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Boxes, History, ShoppingCart, Users } from "lucide-react";
import { RequireRole } from "@/lib/auth";
import { portalGet, portalPost, type AppRole } from "@/lib/portal";
import { DashboardShell, OrderStatusBadge, StatCard } from "@/components/portal/DashboardShell";

const ROLES: AppRole[] = ["admin"];
const ROLE_OPTIONS = ["customer", "pending_staff", "staff", "admin", "blocked"];

type AdminUser = {
  id: number;
  email: string;
  fullName: string | null;
  appRole: string;
  blocked: boolean;
  createdAt: string;
};

type VariantRow = {
  documentId: string;
  color: string;
  size: string;
  sku: string | null;
  stock: number;
  reserved: number;
  available: number;
};

type ProductRow = {
  documentId: string;
  title: string;
  stock: number;
  reserved: number;
  available: number;
  variants: VariantRow[];
};

type InventoryRow = {
  documentId: string;
  title: string;
  productCount: number;
  totalStock: number;
  totalReserved: number;
  available: number;
  products: ProductRow[];
};

type AdminOrder = {
  documentId: string;
  status: string;
  requestedAt: string | null;
  totalItems: number;
  customer: { fullName: string | null; email: string } | null;
  items: { title: string; color: string; size: string; quantity: number }[];
};

type LogRow = {
  id: number;
  action: string;
  targetType: string | null;
  targetId: string | null;
  meta: unknown;
  at: string;
  actor: { fullName: string | null; email: string } | null;
};

type Tab = "overview" | "users" | "inventory" | "orders" | "logs";

export const Route = createFileRoute("/staff/admin-dashboard")({
  head: () => ({ meta: [{ title: "Admin — DomexKids" }] }),
  component: () => (
    <RequireRole roles={ROLES} redirect="/staff/login">
      <AdminDashboard />
    </RequireRole>
  ),
});

function AdminDashboard() {
  const [tab, setTab] = useState<Tab>("overview");

  const usersQuery = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => portalGet<{ users: AdminUser[] }>("/admin/users"),
    refetchInterval: 10000,
  });
  const inventoryQuery = useQuery({
    queryKey: ["admin", "inventory"],
    queryFn: () => portalGet<{ categories: InventoryRow[] }>("/admin/inventory"),
    refetchInterval: 10000,
  });
  const ordersQuery = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: () => portalGet<{ orders: AdminOrder[] }>("/admin/orders"),
    refetchInterval: 10000,
  });

  const users = usersQuery.data?.users ?? [];
  const inventory = inventoryQuery.data?.categories ?? [];
  const orders = ordersQuery.data?.orders ?? [];
  const totalStock = inventory.reduce((n, c) => n + c.totalStock, 0);
  const totalAvailable = inventory.reduce((n, c) => n + c.available, 0);

  return (
    <DashboardShell
      admin
      eyebrow="Admin command center"
      title="Store overview"
      subtitle="Manage users, stock across every variant, and the full order trail."
      tabs={[
        { id: "overview", label: "Overview" },
        { id: "orders", label: "Orders" },
        { id: "inventory", label: "Inventory" },
        { id: "users", label: "Users" },
        { id: "logs", label: "Activity" },
      ]}
      activeTab={tab}
      onTab={(id) => setTab(id as Tab)}
    >
      {tab === "overview" && (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            <StatCard label="Retailers" value={users.length} hint="Registered accounts" />
            <StatCard label="Orders" value={orders.length} hint="All time" />
            <StatCard label="Units in stock" value={totalStock} hint="Across all variants" />
            <StatCard label="Available now" value={totalAvailable} hint="After holds" />
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-3xl border border-border bg-white p-6">
              <h2 className="flex items-center gap-2 font-serif text-xl">
                <ShoppingCart className="h-5 w-5 text-brand" /> Latest orders
              </h2>
              <ul className="mt-4 divide-y divide-border">
                {orders.slice(0, 5).map((o) => (
                  <li key={o.documentId} className="flex items-center justify-between py-2 text-sm">
                    <span className="truncate">
                      {o.customer?.fullName ?? o.customer?.email ?? "Customer"}
                    </span>
                    <OrderStatusBadge status={o.status} />
                  </li>
                ))}
                {orders.length === 0 && (
                  <li className="py-2 text-sm text-muted-foreground">No orders yet.</li>
                )}
              </ul>
            </div>
            <div className="rounded-3xl border border-border bg-white p-6">
              <h2 className="flex items-center gap-2 font-serif text-xl">
                <Boxes className="h-5 w-5 text-brand" /> Low stock
              </h2>
              <ul className="mt-4 divide-y divide-border">
                {inventory
                  .flatMap((c) =>
                    c.products.flatMap((p) => p.variants.map((v) => ({ ...v, product: p.title }))),
                  )
                  .filter((v) => v.available <= 3)
                  .slice(0, 5)
                  .map((v) => (
                    <li
                      key={v.documentId}
                      className="flex items-center justify-between py-2 text-sm"
                    >
                      <span className="truncate">
                        {v.product} · {v.color}/{v.size}
                      </span>
                      <span className="text-destructive">{v.available} left</span>
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        </>
      )}

      {tab === "orders" && <OrdersView orders={orders} />}
      {tab === "inventory" && <InventoryView categories={inventory} />}
      {tab === "users" && <UsersView users={users} />}
      {tab === "logs" && <LogsView />}
    </DashboardShell>
  );
}

function OrdersView({ orders }: { orders: AdminOrder[] }) {
  if (orders.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
        No orders yet.
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {orders.map((o) => (
        <article key={o.documentId} className="rounded-3xl border border-border bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-serif text-lg">
                {o.customer?.fullName ?? o.customer?.email ?? "Customer"}
              </p>
              <p className="text-xs text-muted-foreground">
                #{o.documentId.slice(0, 6)} ·{" "}
                {o.requestedAt ? new Date(o.requestedAt).toLocaleString() : "—"} · {o.totalItems}{" "}
                item(s)
              </p>
            </div>
            <OrderStatusBadge status={o.status} />
          </div>
          <ul className="mt-3 divide-y divide-border">
            {o.items.map((it, i) => (
              <li key={i} className="flex items-center justify-between py-1.5 text-sm">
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
  );
}

function InventoryView({ categories }: { categories: InventoryRow[] }) {
  if (categories.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
        No inventory data yet.
      </div>
    );
  }
  return (
    <div className="space-y-5">
      {categories.map((c) => (
        <section key={c.documentId} className="rounded-3xl border border-border bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-xl">{c.title}</h2>
            <div className="flex gap-4 text-xs text-muted-foreground">
              <span>
                Stock <strong className="text-foreground">{c.totalStock}</strong>
              </span>
              <span>
                On hold <strong className="text-foreground">{c.totalReserved}</strong>
              </span>
              <span>
                Available <strong className="text-brand">{c.available}</strong>
              </span>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            {c.products.map((p) => (
              <div
                key={p.documentId}
                className="rounded-2xl border border-border/70 bg-background/50 p-4"
              >
                <div className="flex items-center justify-between">
                  <p className="font-medium">{p.title}</p>
                  <span className="text-xs text-muted-foreground">
                    {p.available} available of {p.stock}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {p.variants.map((v) => (
                    <span
                      key={v.documentId}
                      className={`rounded-full border px-3 py-1 text-xs ${
                        v.available <= 0
                          ? "border-destructive/30 bg-destructive/5 text-destructive"
                          : v.available <= 3
                            ? "border-amber-300 bg-amber-50 text-amber-700"
                            : "border-border bg-white text-foreground"
                      }`}
                    >
                      {v.color} / {v.size} · {v.available}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function UsersView({ users }: { users: AdminUser[] }) {
  const queryClient = useQueryClient();
  const roleMutation = useMutation({
    mutationFn: (vars: { id: number; appRole: string }) =>
      portalPost(`/admin/users/${vars.id}/role`, { appRole: vars.appRole }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
  });

  if (users.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
        No users yet.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-border bg-white">
      <table className="w-full text-sm">
        <thead className="border-b border-border bg-secondary/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-5 py-3">Retailer</th>
            <th className="px-5 py-3">Role</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="border-b border-border last:border-0">
              <td className="px-5 py-3">
                <p className="font-medium">{u.fullName ?? u.email}</p>
                <p className="text-xs text-muted-foreground">{u.email}</p>
              </td>
              <td className="px-5 py-3">
                <select
                  value={u.appRole}
                  onChange={(e) => roleMutation.mutate({ id: u.id, appRole: e.target.value })}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    u.appRole === "pending_staff"
                      ? "border-amber-400 bg-amber-50"
                      : "border-border bg-background"
                  }`}
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r.replace("_", " ")}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LogsView() {
  const { data } = useQuery({
    queryKey: ["admin", "logs"],
    queryFn: () => portalGet<{ logs: LogRow[] }>("/admin/logs"),
    refetchInterval: 8000,
  });
  const logs = data?.logs ?? [];
  if (logs.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-white p-10 text-center text-sm text-muted-foreground">
        No activity yet.
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {logs.map((l) => (
        <div
          key={l.id}
          className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-white px-5 py-3 text-sm"
        >
          <div className="flex items-center gap-3">
            <History className="h-4 w-4 text-brand" />
            <div>
              <span className="font-medium capitalize">{l.action.replace(/[._]/g, " ")}</span>
              <p className="text-xs text-muted-foreground">
                {l.actor?.fullName ?? l.actor?.email ?? "system"}
                {l.targetType ? ` → ${l.targetType}` : ""}
              </p>
            </div>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">
            {new Date(l.at).toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}
