import { useCallback, useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

// Light and dark themes (UI-specs.md v2.2, "Light theme"). The choice is kept in this browser only; it is not part of
// the account and sends no request. index.html applies the same rule before the first paint.
export type ThemeMode = "light" | "dark";
const STORAGE_KEY = "pmels-theme";
const THEME_COLOR: Record<ThemeMode, string> = { dark: "#202124", light: "#F6F7F9" };

function storedTheme(): ThemeMode | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch { return null; }
}

export function initialTheme(): ThemeMode {
  const stored = storedTheme();
  if (stored) return stored;
  try {
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches) return "light";
  } catch { /* no device preference available */ }
  return "dark";
}

function applyTheme(theme: ThemeMode) {
  document.documentElement.setAttribute("data-bs-theme", theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

export function useThemeMode() {
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  useEffect(() => { applyTheme(theme); }, [theme]);
  const toggle = useCallback(() => {
    setTheme((current) => {
      const next: ThemeMode = current === "dark" ? "light" : "dark";
      try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage unavailable: the switch still works for this page */ }
      return next;
    });
  }, []);
  return { theme, toggle };
}

export function ThemeToggle({ theme, onToggle, className = "" }: { theme: ThemeMode; onToggle: () => void; className?: string }) {
  const Icon = theme === "dark" ? Sun : Moon;
  return <button type="button" className={`btn btn-icon ${className}`.trim()} onClick={onToggle}
    aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
    <Icon aria-hidden="true" size={18} />
  </button>;
}
