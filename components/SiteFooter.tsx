import { BrandLockup } from "@/components/ui/Controls";

const product = [
  { href: "/terminal", label: "Terminal" },
  { href: "/#how", label: "How it works" },
  { href: "/#proof", label: "Proof" },
  { href: "/#compare", label: "Compare" },
];

const docs = [
  { href: "/docs", label: "Overview" },
  { href: "/docs/how-it-works", label: "How Faraday works" },
  { href: "/docs/privacy", label: "Privacy model & threat model" },
  { href: "/docs/routing-report", label: "Routing report" },
  { href: "/docs/faq", label: "FAQ" },
];

export function SiteFooter({ slim = false }: { slim?: boolean }) {
  if (slim) {
    return (
      <footer className="site-footer slim">
        <div className="footer-slim-row">
          <BrandLockup />
          <p>Private BNB Chain reads and sends.</p>
          <nav aria-label="Footer">
            <a href="/docs">Docs</a>
            <a href="/docs/privacy">Privacy</a>
            <a href="https://x.com/0xelegant" target="_blank" rel="noreferrer">
              X
            </a>
            <a href="https://github.com/0xNana/faraday" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
        </div>
        <p className="footer-built">Built on BNB Chain · Powered by Nym</p>
      </footer>
    );
  }

  return (
    <footer className="site-footer">
      <div className="footer-grid">
        <div className="footer-brand">
          <BrandLockup />
          <p>Use BNB Chain without being seen.</p>
        </div>
        <FooterColumn title="Product" links={product} />
        <FooterColumn title="Docs" links={docs} />
        <div>
          <h2>Community</h2>
          <a href="https://x.com/0xelegant" target="_blank" rel="noreferrer">
            X
          </a>
          <a href="https://github.com/0xNana/faraday" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </div>
      </div>
      <div className="footer-base">
        <p>Built on BNB Chain · Powered by Nym</p>
        <p>© 2026 Faraday</p>
      </div>
    </footer>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: Array<{ href: string; label: string }>;
}) {
  return (
    <div>
      <h2>{title}</h2>
      {links.map((link) => (
        <a key={link.href} href={link.href}>
          {link.label}
        </a>
      ))}
    </div>
  );
}
