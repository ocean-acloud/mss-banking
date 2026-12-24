"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { App, ConfigProvider, theme as antdTheme } from "antd";
import viVN from "antd/locale/vi_VN";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

interface ThemeContextValue {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "system",
  resolved: "light",
  setMode: () => {},
});

const STORAGE_KEY = "acloud_theme";

function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === "dark") return "dark";
  if (mode === "light") return "light";
  if (typeof window !== "undefined") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return "light";
}

export function useThemeMode() {
  return useContext(ThemeContext);
}

export default function AntdProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mode, setModeState] = useState<ThemeMode>("system");
  const [resolved, setResolved] = useState<ResolvedTheme>("light");

  // Hydrate preference on mount
  useEffect(() => {
    let saved: ThemeMode = "system";
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === "light" || raw === "dark" || raw === "system") saved = raw;
    } catch {
      // ignore storage access errors
    }
    setModeState(saved);
    const nextResolved = resolveTheme(saved);
    setResolved(nextResolved);
    document.documentElement.classList.toggle("dark", nextResolved === "dark");
  }, []);

  // Listen to OS color scheme changes when mode === "system"
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      if (mode === "system") {
        const next = mq.matches ? "dark" : "light";
        setResolved(next);
        document.documentElement.classList.toggle("dark", next === "dark");
      }
    };
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    const nextResolved = resolveTheme(next);
    setResolved(nextResolved);
    document.documentElement.classList.toggle("dark", nextResolved === "dark");
  }, []);

  const contextValue = useMemo(
    () => ({ mode, resolved, setMode }),
    [mode, resolved, setMode]
  );

  const isDark = resolved === "dark";

  return (
    <ThemeContext.Provider value={contextValue}>
      <AntdRegistry>
        <ConfigProvider
          locale={viVN}
          theme={{
            algorithm: isDark
              ? antdTheme.darkAlgorithm
              : antdTheme.defaultAlgorithm,
            token: {
              colorPrimary: isDark ? "#14b8a6" : "#0f766e",
              colorInfo: isDark ? "#38bdf8" : "#0284c7",
              colorInfoBg: isDark ? "rgba(14, 165, 233, 0.12)" : "#f0f9ff",
              colorInfoBorder: isDark ? "rgba(56, 189, 248, 0.35)" : "#bae6fd",
              colorSuccess: isDark ? "#22c55e" : "#15803d",
              colorSuccessBg: isDark ? "rgba(34, 197, 94, 0.12)" : "#f0fdf4",
              colorSuccessBorder: isDark ? "rgba(34, 197, 94, 0.35)" : "#bbf7d0",
              colorWarning: isDark ? "#f59e0b" : "#b45309",
              colorWarningBg: isDark ? "rgba(245, 158, 11, 0.12)" : "#fffbeb",
              colorWarningBorder: isDark ? "rgba(245, 158, 11, 0.35)" : "#fde68a",
              colorError: isDark ? "#ef4444" : "#b91c1c",
              colorErrorBg: isDark ? "rgba(239, 68, 68, 0.12)" : "#fef2f2",
              colorErrorBorder: isDark ? "rgba(239, 68, 68, 0.35)" : "#fecaca",
              colorBgLayout: isDark ? "#0b1120" : "#f4f6f8",
              colorBgContainer: isDark ? "#111827" : "#ffffff",
              colorBgElevated: isDark ? "#1f2937" : "#ffffff",
              colorBorder: isDark ? "#1f2937" : "#e2e8f0",
              colorText: isDark ? "#f1f5f9" : "#0f172a",
              colorTextSecondary: isDark ? "#94a3b8" : "#475569",
              borderRadius: 10,
              fontFamily:
                'var(--font-inter), "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
              controlHeight: 40,
            },
            components: {
              Card: {
                borderRadiusLG: 14,
                headerFontSize: 15,
              },
              Button: {
                fontWeight: 600,
                borderRadius: 8,
              },
              Table: {
                headerBg: isDark ? "#1e293b" : "#f8fafc",
                headerColor: isDark ? "#cbd5e1" : "#475569",
                rowHoverBg: isDark ? "#1e293b" : "#f8fafc",
              },
              Input: {
                borderRadius: 8,
              },
              InputNumber: {
                borderRadius: 8,
              },
            },
          }}
        >
          <App>{children}</App>
        </ConfigProvider>
      </AntdRegistry>
    </ThemeContext.Provider>
  );
}
