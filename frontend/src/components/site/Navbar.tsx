import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LogIn, Menu, User, X } from "lucide-react";
import { navLinks } from "@/lib/site-config";
import { useAuth } from "@/lib/auth";

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useAuth();

  const isStaff =
    user?.appRole === "admin" || user?.appRole === "staff" || user?.appRole === "pending_staff";
  const accountPath = isStaff ? "/staff/dashboard" : user ? "/showroom" : "/login";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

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
            <Link
              to={accountPath}
              aria-label={user ? "My account" : "Sign in"}
              title={user ? "My account" : "Sign in"}
              className="grid h-11 w-11 place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-foreground hover:text-background"
            >
              {user ? <User className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
            </Link>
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
          <Link
            to={accountPath}
            onClick={() => setOpen(false)}
            className="btn-outline mt-10 w-full gap-2"
          >
            {user ? <User className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
            {user ? "My account" : "Sign in"}
          </Link>
          <Link to="/contact" onClick={() => setOpen(false)} className="btn-solid mt-3 w-full">
            Send Enquiry
          </Link>
        </aside>
      </div>
    </>
  );
}
