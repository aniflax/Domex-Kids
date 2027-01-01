import { Link, useNavigate } from "@tanstack/react-router";
import { Boxes, LayoutDashboard, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth";

export function DashboardShell({
  eyebrow,
  title,
  subtitle,
  tabs,
  activeTab,
  onTab,
  children,
  admin,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  tabs: { id: string; label: string }[];
  activeTab: string;
  onTab: (id: string) => void;
  children: React.ReactNode;
  admin?: boolean;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const initial = (user?.fullName ?? user?.email ?? "?").charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="container-x mx-auto flex h-20 max-w-6xl items-center justify-between">
          <Link to="/" className="flex items-baseline gap-2">
            <span className="font-serif text-2xl font-semibold tracking-wider">DOMEX</span>
            <span className="text-[0.6rem] tracking-[0.35em] text-brand">KIDS</span>
          </Link>
          <div className="flex items-center gap-3">
            {user?.appRole === "admin" && (
              <>
                <Link
                  to="/staff/catalog"
                  className="btn-outline hidden gap-2 md:inline-flex"
                >
                  <Boxes className="h-4 w-4" />
                  Catalog
                </Link>
                <Link
                  to={admin ? "/staff/dashboard" : "/staff/admin-dashboard"}
                  className="btn-outline hidden gap-2 md:inline-flex"
                >
                  {admin ? (
                    <LayoutDashboard className="h-4 w-4" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {admin ? "Staff view" : "Admin"}
                </Link>
              </>
            )}
            <div className="flex items-center gap-2">
              <div className="grid h-10 w-10 place-items-center overflow-hidden rounded-full border border-border bg-card">
                {user?.picture ? (
                  <img src={user.picture} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="font-serif text-sm text-brand">{initial}</span>
                )}
              </div>
              <button
                onClick={() => {
                  logout();
                  navigate({ to: "/staff/login" });
                }}
                aria-label="Sign out"
                className="grid h-10 w-10 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:text-destructive"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="container-x mx-auto max-w-6xl py-10">
        <div className="text-xs uppercase tracking-[0.28em] text-brand">{eyebrow}</div>
        <h1 className="mt-2 font-serif text-4xl md:text-5xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}

        <div className="mt-8 flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => onTab(t.id)}
              className={`rounded-full border px-5 py-2 text-sm font-medium capitalize transition-colors ${
                activeTab === t.id
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-white p-5">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 font-serif text-3xl">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function OrderStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    requested: "bg-amber-50 text-amber-700 border-amber-200",
    approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
    picking: "bg-sky-50 text-sky-700 border-sky-200",
    ready: "bg-brand/10 text-brand border-brand/30",
    completed: "bg-muted text-muted-foreground border-border",
    cancelled: "bg-destructive/5 text-destructive border-destructive/20",
  };
  return (
    <span
      className={`rounded-full border px-3 py-1 text-xs font-medium capitalize ${
        styles[status] ?? "border-border bg-muted text-muted-foreground"
      }`}
    >
      {status.replace("_", " ")}
    </span>
  );
}
