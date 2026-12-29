import { BrandLockup } from "@/components/ui/Controls";
import { ThemeToggle } from "@/components/ThemeToggle";
import { RouteStory } from "@/components/landing/RouteStory";
import { ProofStrip } from "@/components/landing/ProofStrip";
import { SiteFooter } from "@/components/SiteFooter";

export function LandingPage() {
  return (
    <div className="site">
      <header className="float-nav">
        <BrandLockup />
        <nav className="float-links" aria-label="Product">
          <a href="#how">How it works</a>
          <a href="#proof">Proof</a>
          <a href="#compare">Compare</a>
          <a href="/docs">Docs</a>
        </nav>
        <div className="nav-actions">
          <ThemeToggle />
          <a className="btn btn-blue" href="/terminal">
            Open terminal
          </a>
        </div>
      </header>

      <main>
        <section className="hero-stage">
          <div className="hero-copy">
            <h1>
              Use BNB Chain
              <br />
              without being seen.
            </h1>
            <p>
              Faraday sends your wallet&apos;s requests through a private network, so the services
              you use never see where you are or which wallets belong together.
            </p>
            <div className="hero-actions">
              <a className="btn btn-blue" href="/terminal">
                Open the shielded terminal
              </a>
              <a className="btn btn-ghost" href="#how">
                See how it works
              </a>
            </div>
          </div>
          <RouteStory />

          <div className="product-peek" aria-hidden="true">
            <div className="peek-bar">
              <span className="brand-mark" />
              Faraday
              <span className="peek-status">Shielded</span>
            </div>
            <div className="peek-shell">
              <aside>
                <span className="on">Shield</span>
                <span>Explore</span>
                <span>Broadcast</span>
                <span>Audit</span>
              </aside>
              <div className="peek-body">
                <div>
                  <span>Your address</span>
                  <strong>Hidden</strong>
                </div>
                <div>
                  <span>Seen by BNB Chain</span>
                  <strong>Exit only</strong>
                </div>
                <div>
                  <span>Latest block</span>
                  <strong>Read privately</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="band" id="how">
          <p className="kicker">How it works</p>
          <h2>Your wallet. Three private hops. Then BNB Chain.</h2>
          <p className="band-copy">
            BNB Chain only sees the exit. It never sees the address you started from.
          </p>
          <ol className="route">
            <li>
              <span>1</span>
              <strong>Your wallet</strong>
              <p>The request leaves your browser already wrapped for the private network.</p>
            </li>
            <li>
              <span>2</span>
              <strong>Three private hops</strong>
              <p>Each hop only knows the stop before it and the stop after it.</p>
            </li>
            <li>
              <span>3</span>
              <strong>BNB Chain</strong>
              <p>The service receives the request from the exit, not from you.</p>
            </li>
          </ol>
        </section>

        <section className="band" id="proof">
          <p className="kicker">Verified, not assumed</p>
          <h2>The shield is checked, not promised.</h2>
          <ProofStrip />
        </section>

        <section className="band" id="compare">
          <p className="kicker">Clearnet and Faraday</p>
          <h2>What the other side can see.</h2>
          <div className="compare">
            <div className="compare-head">
              <span />
              <span>Without Faraday</span>
              <span>With Faraday</span>
            </div>
            {[
              ["Where you are", "Visible", "Hidden"],
              ["Which wallets belong together", "Easy to link", "Separated"],
              ["When you made the request", "Visible", "Covered by the private route"],
              ["If the private route is down", "The request still goes out", "Faraday stops"],
            ].map(([label, plain, shielded]) => (
              <div className="compare-row" key={label}>
                <span>{label}</span>
                <span className="bad">{plain}</span>
                <span className="good">{shielded}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="band promise">
          <h2>If the private route is unavailable, Faraday stops. It never falls back to exposing you.</h2>
          <a className="btn btn-blue" href="/terminal">
            Open the shielded terminal
          </a>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
