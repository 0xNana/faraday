"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const links = [
  { href: "/docs", label: "Overview" },
  { href: "/docs/how-it-works", label: "How Faraday works" },
  { href: "/docs/privacy", label: "Privacy model & threat model" },
  { href: "/docs/routing-report", label: "Routing report" },
  { href: "/docs/faq", label: "FAQ" },
];

export function DocsNav() {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname]);
  return (
    <nav className="docs-nav" aria-label="Docs" ref={navRef}>
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          aria-current={pathname === link.href ? "page" : undefined}
        >
          {link.label}
        </a>
      ))}
    </nav>
  );
}
