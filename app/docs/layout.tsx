import { BrandLockup } from "@/components/ui/Controls";
import { ThemeToggle } from "@/components/ThemeToggle";
import { DocsNav } from "@/components/docs/DocsNav";
import { SiteFooter } from "@/components/SiteFooter";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="docs-shell">
      <header className="docs-bar">
        <BrandLockup />
        <nav aria-label="Product">
          <a href="/terminal">Terminal</a>
          <a href="/docs">Docs</a>
          <ThemeToggle />
        </nav>
      </header>
      <div className="docs-body">
        <DocsNav />
        <article className="docs-article">{children}</article>
      </div>
      <SiteFooter />
    </div>
  );
}
