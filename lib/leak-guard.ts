import {
  ECHO_HOSTS,
  NYM_API_HOST,
  ROUTED_RPC_HOSTS,
} from "./constants";

export type TrafficClass = "MIXNET" | "CLEARNET" | "BLOCKED";

export type TrafficEvent = {
  id: string;
  at: number;
  method: string;
  url: string;
  host: string;
  classification: TrafficClass;
  detail: string;
  blockedBy?: "leak-guard" | "csp";
};

type Listener = (event: TrafficEvent) => void;

const listeners = new Set<Listener>();
const history: TrafficEvent[] = [];

let installed = false;
let nativeFetch: typeof fetch | null = null;
let nativeOpen: typeof XMLHttpRequest.prototype.open | null = null;
let seq = 0;

function hostOf(url: string): string {
  try {
    return new URL(url, typeof location === "undefined" ? "http://localhost" : location.href)
      .hostname;
  } catch {
    return "";
  }
}

function classifyHost(host: string): { classification: TrafficClass; detail: string } {
  if (!host) {
    return { classification: "BLOCKED", detail: "Unparseable URL" };
  }
  if (typeof location !== "undefined" && host === location.hostname) {
    return {
      classification: "CLEARNET",
      detail: "Same-origin Faraday asset or helper",
    };
  }
  if (host === "localhost" || host === "127.0.0.1") {
    return {
      classification: "CLEARNET",
      detail: "Same-origin Faraday asset or helper",
    };
  }
  if (host === NYM_API_HOST) {
    return {
      classification: "CLEARNET",
      detail: "Permitted Nym validator bootstrap",
    };
  }
  if ((ECHO_HOSTS as readonly string[]).includes(host)) {
    return {
      classification: "CLEARNET",
      detail: "Permitted direct IP-echo baseline",
    };
  }
  if ((ROUTED_RPC_HOSTS as readonly string[]).includes(host)) {
    return {
      classification: "BLOCKED",
      detail: "Direct BNB Chain RPC bypasses the mixnet",
    };
  }
  return {
    classification: "BLOCKED",
    detail: "Host is outside the Faraday clearnet allow-list",
  };
}

function emit(partial: Omit<TrafficEvent, "id" | "at">): TrafficEvent {
  const event: TrafficEvent = {
    id: `t${++seq}`,
    at: Date.now(),
    ...partial,
  };
  history.unshift(event);
  if (history.length > 250) history.pop();
  for (const listener of listeners) listener(event);
  return event;
}

export function recordMixnetRequest(url: string, method = "POST"): TrafficEvent {
  return emit({
    method,
    url,
    host: hostOf(url),
    classification: "MIXNET",
    detail: "Routed through Nym mixFetch",
  });
}

export function recordCspBlock(url: string, detail: string): TrafficEvent {
  return emit({
    method: "GET",
    url,
    host: hostOf(url),
    classification: "BLOCKED",
    detail,
    blockedBy: "csp",
  });
}

export function subscribeTraffic(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getTrafficHistory(): TrafficEvent[] {
  return [...history];
}

export function getNativeFetch(): typeof fetch {
  if (nativeFetch) return nativeFetch;
  if (typeof window !== "undefined") return window.fetch.bind(window);
  return fetch;
}

function inspectAndMaybeBlock(
  url: string,
  method: string,
): { allow: boolean; event: TrafficEvent } {
  const host = hostOf(url);
  const { classification, detail } = classifyHost(host);
  const event = emit({
    method,
    url,
    host,
    classification,
    detail,
    blockedBy: classification === "BLOCKED" ? "leak-guard" : undefined,
  });
  return { allow: classification !== "BLOCKED", event };
}

export function installLeakGuard(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  nativeFetch = window.fetch.bind(window);
  window.fetch = function faradayFetch(input: RequestInfo | URL, init?: RequestInit) {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (
      init?.method ||
      (typeof input === "object" && "method" in input ? input.method : "GET") ||
      "GET"
    ).toUpperCase();
    const { allow, event } = inspectAndMaybeBlock(url, method);
    if (!allow) {
      return Promise.reject(
        new Error(
          `Faraday leak guard blocked a direct request to ${event.host || url}`,
        ),
      );
    }
    return nativeFetch!(input, init);
  };

  nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function faradayOpen(
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    const href = String(url);
    const { allow, event } = inspectAndMaybeBlock(href, method.toUpperCase());
    if (!allow) {
      throw new Error(
        `Faraday leak guard blocked a direct XHR to ${event.host || href}`,
      );
    }
    return nativeOpen!.call(
      this,
      method,
      href,
      async ?? true,
      username ?? undefined,
      password ?? undefined,
    );
  };

  window.addEventListener("securitypolicyviolation", (event) => {
    const blocked = event.blockedURI || event.sourceFile || "";
    if (!blocked) return;
    recordCspBlock(
      blocked,
      `CSP ${event.violatedDirective || event.effectiveDirective} blocked ${blocked}`,
    );
  });
}

export const LEAK_GUARD_LIMITS = [
  "The guard wraps window.fetch and XMLHttpRequest.prototype.open in this page only.",
  "It cannot intercept iframes, navigator.sendBeacon, <img>, <script>, or a wallet extension's own sockets.",
  "Faraday uses none of those channels for BNB Chain RPC or wallet lookups.",
  "mixFetch never touches window.fetch; mixnet payload travels inside the entry-gateway WebSocket.",
  "Content Security Policy is the enforcement layer: BNB RPC hosts are omitted from connect-src.",
];
