import { TUNNEL_SETUP_TIMEOUT_MS } from "./constants";
import { recordMixnetRequest } from "./leak-guard";

type MixFetchModule = typeof import("@nymproject/mix-fetch");

export type TunnelUiState =
  | "disconnected"
  | "bootstrapping"
  | "shielded"
  | "failed"
  | "spent";

let modulePromise: Promise<MixFetchModule> | null = null;
let tunnelPromise: Promise<number> | null = null;
let setupMs: number | null = null;
let spent = false;

async function loadMixFetch(): Promise<MixFetchModule> {
  modulePromise ??= import("@nymproject/mix-fetch");
  return modulePromise;
}

export function getSetupMs(): number | null {
  return setupMs;
}

export function isTunnelSpent(): boolean {
  return spent;
}

export async function ensureTunnel(): Promise<number> {
  if (spent) {
    throw new Error(
      "The mixnet WASM instance is spent after disconnect. Reload the page to bring a new tunnel up.",
    );
  }
  if (tunnelPromise) return tunnelPromise;

  tunnelPromise = (async () => {
    const started = performance.now();
    const mix = await loadMixFetch();
    await Promise.race([
      mix.setupMixTunnel(),
      new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Tunnel setup exceeded ${TUNNEL_SETUP_TIMEOUT_MS} ms`));
        }, TUNNEL_SETUP_TIMEOUT_MS);
      }),
    ]);
    setupMs = Math.round(performance.now() - started);
    return setupMs;
  })().catch((error) => {
    tunnelPromise = null;
    throw error;
  });

  return tunnelPromise;
}

export async function shieldedFetch(
  input: string,
  init?: RequestInit,
): Promise<Response> {
  await ensureTunnel();
  const mix = await loadMixFetch();
  recordMixnetRequest(input, (init?.method || "GET").toUpperCase());
  return mix.mixFetch(input, init);
}

export async function disconnectTunnel(): Promise<void> {
  const mix = await loadMixFetch();
  await mix.disconnectMixTunnel();
  spent = true;
  tunnelPromise = null;
}

export async function readTunnelState(): Promise<string> {
  try {
    const mix = await loadMixFetch();
    const state = await mix.getTunnelState();
    if (typeof state === "string") return state;
    if (state && typeof state === "object" && "state" in state) {
      return String((state as { state: unknown }).state);
    }
    return JSON.stringify(state);
  } catch {
    return spent ? "shutdown" : "connecting";
  }
}
