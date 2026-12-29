"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { RainbowKitProvider, darkTheme } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { wagmiConfig } from "@/lib/wagmi";

function LocalAvatar({ address, size }: { address: string; size: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#171c33",
        color: "#7ebcff",
        fontSize: Math.max(10, size / 3),
        border: "1px solid rgba(255,255,255,0.12)",
      }}
    >
      {address.slice(2, 4).toUpperCase()}
    </span>
  );
}

export function Providers({ children }: { children: ReactNode }) {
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
          theme={darkTheme({
            accentColor: "#0091FD",
            accentColorForeground: "#000000",
            borderRadius: "large",
            fontStack: "system",
            overlayBlur: "small",
          })}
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
