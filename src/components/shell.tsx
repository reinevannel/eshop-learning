import { Link, useRouterState } from "@tanstack/react-router";
import { Menu, ShoppingBag, X } from "lucide-react";
import { useState } from "react";

import { cartCount, useCart, useCartReady } from "@/lib/boutique/cart";
import { cn } from "@/lib/cn";

const LINKS = [
  { to: "/boutique", label: "Boutique" },
  { to: "/coffrets", label: "Coffrets" },
  { to: "/cuisine", label: "Cuisine" },
  { to: "/histoire", label: "Histoire" },
  { to: "/atelier", label: "Atelier" },
  { to: "/apprendre", label: "Lire le code" },
] as const;

export function Shell({ children }: { children: React.ReactNode }) {
  const ready = useCartReady();
  const lines = useCart((state) => state.lines);
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const count = ready ? cartCount(lines) : 0;

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-parchment focus:px-3 focus:py-2">
        Aller au contenu
      </a>
      <header className="sticky top-0 z-30 bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link to="/" className="min-w-0" onClick={() => setOpen(false)}>
            <span className="block font-display text-3xl leading-none text-ink">Double Univers</span>
            <span className="block text-sm text-muted">Garde-manger & friandises canines</span>
          </Link>
          <nav className="ml-auto hidden items-center gap-0.5 md:flex" aria-label="Principale">
            {LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className={cn(
                  "min-h-11 px-2 py-2 text-sm text-ink",
                  path === link.to || path.startsWith(`${link.to}/`) ? "underline decoration-moss decoration-2 underline-offset-8" : "",
                )}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <Link
            to="/panier"
            aria-label={count > 0 ? `Panier, ${count} article${count > 1 ? "s" : ""}` : "Panier"}
            className="relative ml-auto inline-flex min-h-11 min-w-11 items-center justify-center md:ml-0"
          >
            <ShoppingBag strokeWidth={1.75} />
            {ready && count > 0 ? (
              <span className="absolute top-1 right-0 min-w-5 rounded-tag bg-berry px-1 text-center text-xs text-on-dark tabular-nums">
                {count}
              </span>
            ) : null}
          </Link>
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center md:hidden"
            aria-expanded={open}
            aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        {open ? (
          <nav className="flex flex-col border-t border-sage/40 px-4 py-2 md:hidden" aria-label="Mobile">
            {LINKS.map((link) => (
              <Link key={link.to} to={link.to} className="min-h-11 py-2" onClick={() => setOpen(false)}>
                {link.label}
              </Link>
            ))}
          </nav>
        ) : null}
        <div className="rule-double" />
      </header>
      <main id="contenu" className="flex-1">
        {children}
      </main>
      <footer className="mt-16 border-t border-sage/40">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted md:flex-row md:items-center md:justify-between">
          <p>Atelier familial. Deux univers, des colis qui ne se mélangent pas. Les coffrets partent par fournée.</p>
          <p>Démonstration : les lots sont réels dans l'atelier, le paiement ne l'est pas.</p>
        </div>
      </footer>
    </div>
  );
}
