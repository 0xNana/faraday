"use client";

import { connectorsForWallets, type Wallet } from "@rainbow-me/rainbowkit";
import { bsc, bscTestnet } from "wagmi/chains";
import { createConfig, custom, injected } from "wagmi";
import { NETWORKS, type NetworkId } from "./constants";
import { rawRpc } from "./rpc";
import type { InjectedEthereum } from "./wallet";

type FlaggedProvider = InjectedEthereum & {
  isMetaMask?: boolean;
  isRabby?: boolean;
  isCoinbaseWallet?: boolean;
};

function browserWindow() {
  return typeof window === "undefined" ? undefined : window;
}

function providers(): FlaggedProvider[] {
  const ethereum = browserWindow()?.ethereum as FlaggedProvider | undefined;
  if (!ethereum) return [];
  if (Array.isArray(ethereum.providers) && ethereum.providers.length > 0) {
    return ethereum.providers as FlaggedProvider[];
  }
  return [ethereum];
}

function findProvider(match: (provider: FlaggedProvider) => boolean) {
  return providers().find(match);
}

function icon(mark: string, background: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${background}"/><text x="16" y="21" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="12">${mark}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function injectedWallet(options: {
  id: string;
  name: string;
  mark: string;
  background: string;
  installed: () => boolean;
  target?: NonNullable<Parameters<typeof injected>[0]>["target"];
}): () => Wallet {
  return () => ({
    id: options.id,
    name: options.name,
    iconUrl: icon(options.mark, options.background),
    iconBackground: options.background,
    installed: options.installed() ? true : undefined,
    createConnector: (walletDetails) => {
      const connector = injected(options.target ? { target: options.target } : undefined);
      return (config) => ({
        ...connector(config),
        ...walletDetails,
      });
    },
  });
}

const metaMaskInjected = injectedWallet({
  id: "metaMask",
  name: "MetaMask",
  mark: "M",
  background: "#E2761B",
  installed: () => Boolean(findProvider((provider) => Boolean(provider.isMetaMask) && !provider.isRabby)),
  target: {
    id: "metaMask",
    name: "MetaMask",
    provider: () =>
      findProvider((provider) => Boolean(provider.isMetaMask) && !provider.isRabby) as never,
  },
});

const rabbyInjected = injectedWallet({
  id: "rabby",
  name: "Rabby",
  mark: "R",
  background: "#7084FF",
  installed: () => Boolean(findProvider((provider) => Boolean(provider.isRabby))),
  target: {
    id: "rabby",
    name: "Rabby",
    provider: () => findProvider((provider) => Boolean(provider.isRabby)) as never,
  },
});

const coinbaseInjected = injectedWallet({
  id: "coinbase",
  name: "Coinbase Wallet",
  mark: "C",
  background: "#0052FF",
  installed: () =>
    Boolean(
      findProvider((provider) => Boolean(provider.isCoinbaseWallet)) ||
        (browserWindow() as Window & { coinbaseWalletExtension?: unknown } | undefined)
          ?.coinbaseWalletExtension,
    ),
  target: {
    id: "coinbase",
    name: "Coinbase Wallet",
    provider: () => {
      const extension = (
        browserWindow() as Window & { coinbaseWalletExtension?: FlaggedProvider } | undefined
      )?.coinbaseWalletExtension;
      return (extension ||
        findProvider((provider) => Boolean(provider.isCoinbaseWallet))) as never;
    },
  },
});

const genericInjected = injectedWallet({
  id: "injected",
  name: "Browser wallet",
  mark: "W",
  background: "#0091FD",
  installed: () => providers().length > 0,
});

function mixnetProvider(networkId: NetworkId) {
  return {
    async request({ method, params }: { method: string; params?: unknown }) {
      const { result } = await rawRpc(
        NETWORKS[networkId].rpcUrl,
        method,
        Array.isArray(params) ? params : [],
      );
      return result;
    },
  };
}

export const wagmiConfig = createConfig({
  chains: [bscTestnet, bsc],
  connectors: connectorsForWallets(
    [
      {
        groupName: "Browser wallets",
        wallets: [metaMaskInjected, rabbyInjected, coinbaseInjected, genericInjected],
      },
    ],
    {
      appName: "Faraday",
      appDescription: "Use BNB Chain without being seen.",
      // Required by the connector helper. No WalletConnect wallet is registered,
      // so this value is unused and no relay is opened.
      projectId: "",
    },
  ),
  transports: {
    [bsc.id]: custom(mixnetProvider(56)),
    [bscTestnet.id]: custom(mixnetProvider(97)),
  },
  ssr: true,
  multiInjectedProviderDiscovery: false,
});
