"use client";

import { applyTheme, readTheme } from "@/lib/theme";

export function ThemeToggle() {
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label="Switch color theme"
      onClick={() => applyTheme(readTheme() === "dark" ? "light" : "dark")}
    >
      <svg className="theme-icon theme-icon-moon" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M15.4 12.6A6.2 6.2 0 0 1 7.4 4.6 6.4 6.4 0 1 0 15.4 12.6Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      <svg className="theme-icon theme-icon-sun" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="3.1" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M10 2.4v1.7M10 15.9v1.7M2.4 10h1.7M15.9 10h1.7M4.5 4.5l1.2 1.2M14.3 14.3l1.2 1.2M15.5 4.5l-1.2 1.2M5.7 14.3l-1.2 1.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
