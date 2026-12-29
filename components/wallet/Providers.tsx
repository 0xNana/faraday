"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { RainbowKitProvider, darkTheme, lightTheme } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { THEME_EVENT, readTheme, type ThemeName } from "@/lib/theme";
import { wagmiConfig } from "@/lib/wagmi";

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener(THEME_EVENT, onStoreChange);
  return () => window.removeEventListener(THEME_EVENT, onStoreChange);
}

function LocalAvatar({ address, size }: { address: string; size: number }) {
  return (
    <span
      aria-hidden="true"
      className="wallet-avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, size / 3),
      }}
    >
      {address.slice(2, 4).toUpperCase()}
    </span>
  );
}

function rainbowTheme(theme: ThemeName) {
  const shared = {
    accentColor: "#0091FD",
    accentColorForeground: "#000000",
    borderRadius: "large" as const,
    fontStack: "system" as const,
    overlayBlur: "small" as const,
  };
  return theme === "dark" ? darkTheme(shared) : lightTheme(shared);
}

export function Providers({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as const);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider
          theme={rainbowTheme(theme)}
          initialChain={bscTestnet}
          showRecentTransactions={false}
          avatar={LocalAvatar}
          appInfo={{
            appName: "Faraday",
            learnMoreUrl: "/docs/privacy",
          }}
        >
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
