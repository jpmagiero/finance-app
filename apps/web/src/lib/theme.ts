import { useEffect, useState } from "react";

const storageKey = "finance-theme";
const systemColorScheme = "(prefers-color-scheme: dark)";

export type ThemePreference = "system" | "light" | "dark";

export function themePreferenceFrom(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function useThemePreference() {
  const [preference, setPreference] = useState(() =>
    themePreferenceFrom(document.documentElement.dataset.themePreference),
  );

  useEffect(() => {
    const media = window.matchMedia(systemColorScheme);
    const root = document.documentElement;
    const applyPreference = () => {
      root.dataset.themePreference = preference;
      root.dataset.theme =
        preference === "system" ? (media.matches ? "dark" : "light") : preference;
    };

    applyPreference();
    media.addEventListener("change", applyPreference);
    return () => media.removeEventListener("change", applyPreference);
  }, [preference]);

  useEffect(() => {
    const syncPreference = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null)
        setPreference(themePreferenceFrom(event.newValue));
    };
    window.addEventListener("storage", syncPreference);
    return () => window.removeEventListener("storage", syncPreference);
  }, []);

  function chooseTheme(value: ThemePreference) {
    setPreference(value);
    try {
      if (value === "system") window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, value);
    } catch {
      // The preference still applies to this session when storage is unavailable.
    }
  }

  return [preference, chooseTheme] as const;
}
