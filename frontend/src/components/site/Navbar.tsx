import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LogIn, LogOut, Menu, ShoppingBag, User, X } from "lucide-react";
import { navLinks } from "@/lib/site-config";
import { useAuth } from "@/lib/auth";

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement>(null);

  const isStaff =
    user?.appRole === "admin" || user?.appRole === "staff" || user?.appRole === "pending_staff";
  const displayName = user?.fullName ?? user?.email ?? "My account";
  const initial = (user?.fullName ?? user?.email ?? "?").charAt(0).toUpperCase();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate({ to: "/" });
  };

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
          scrolled || open
            ? "bg-background/85 shadow-[0_1px_0_var(--border)] backdrop-blur-md"
            : "bg-transparent"
        }`}
      >
        <div className="container-x mx-auto flex h-20 max-w-7xl items-center justify-between">
          <Link to="/" className="flex items-baseline gap-2">
            <span className="font-serif text-2xl font-semibold tracking-wider">DOMEX</span>
            <span className="text-[0.6rem] tracking-[0.35em] text-brand">KIDS</span>
          </Link>
          <nav className="hidden items-center gap-7 lg:flex" aria-label="Primary">
            {navLinks.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className="link-underline text-[0.78rem] font-medium tracking-wider uppercase text-foreground/80 hover:text-foreground"
                activeOptions={{ exact: l.to === "/" }}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <Link to="/contact" className="btn-outline hidden md:inline-flex">
              Enquire
            </Link>

            {user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="Account menu"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="grid h-11 w-11 place-items-center overflow-hidden rounded-full border border-border bg-card text-foreground transition-colors hover:border-brand"
                >
                  {user.picture ? (
                    <img src={user.picture} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="font-serif text-base text-brand">{initial}</span>
                  )}
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-border bg-card shadow-lift"
                  >
                    <div className="flex items-center gap-3 border-b border-border px-4 py-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
                        {user.picture ? (
                          <img src={user.picture} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span className="font-serif text-brand">{initial}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{displayName}</p>
                        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                        <p className="mt-0.5 text-[0.65rem] uppercase tracking-wide text-brand">
                          {user.appRole.replace("_", " ")}
                        </p>
                      </div>
                    </div>
                    <div className="py-1">
                      <Link
                        to="/account"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent/10"
                      >
                        <User className="h-4 w-4 text-muted-foreground" /> My profile
                      </Link>
                      {!isStaff && (
                        <Link
                          to="/cart"
                          onClick={() => setMenuOpen(false)}
                          className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent/10"
                        >
                          <ShoppingBag className="h-4 w-4 text-muted-foreground" /> My cart
                        </Link>
                      )}
                      {isStaff && (
                        <Link
                          to="/staff/dashboard"
                          onClick={() => setMenuOpen(false)}
                          className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent/10"
                        >
                          <ShoppingBag className="h-4 w-4 text-muted-foreground" /> Dashboard
                        </Link>
                      )}
                    </div>
                    <button
                      onClick={handleLogout}
                      className="flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-sm text-destructive hover:bg-destructive/5"
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="btn-solid h-11 gap-2 px-5" aria-label="Sign in">
                <LogIn className="h-4 w-4" />
                Sign in
              </Link>
            )}

            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setOpen(true)}
              className="grid h-11 w-11 place-items-center rounded-full border border-border lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <div className={`fixed inset-0 z-[100] lg:hidden ${open ? "visible" : "invisible"}`}>
        <div className="absolute inset-0 bg-white" onClick={() => setOpen(false)} />
        <aside
          className={`absolute inset-0 flex flex-col bg-white p-8 transition-transform duration-500 ${
            open ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-serif text-xl text-foreground">DOMEX KIDS</span>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="grid h-10 w-10 place-items-center rounded-full border border-border text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <nav className="mt-10 flex flex-col gap-5">
            {navLinks.map((l, i) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className="font-serif text-2xl text-foreground transition-colors hover:text-brand"
                style={{ transitionDelay: `${i * 30}ms` }}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          {user ? (
            <Link
              to="/account"
              onClick={() => setOpen(false)}
              className="btn-outline mt-10 w-full gap-2"
            >
              <User className="h-4 w-4" /> {displayName}
            </Link>
          ) : (
            <Link
              to="/login"
              onClick={() => setOpen(false)}
              className="btn-outline mt-10 w-full gap-2"
            >
              <LogIn className="h-4 w-4" /> Sign in
            </Link>
          )}
          {user && (
            <button
              onClick={() => {
                setOpen(false);
                handleLogout();
              }}
              className="btn-solid mt-3 w-full gap-2"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          )}
          <Link to="/contact" onClick={() => setOpen(false)} className="btn-solid mt-3 w-full">
            Send Enquiry
          </Link>
        </aside>
      </div>
    </>
  );
}
