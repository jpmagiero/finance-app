import { SunMoon } from "lucide-react";
import { type ThemePreference, themePreferenceFrom } from "../lib/theme";

export function ThemeSelect({
  preference,
  onChange,
}: {
  preference: ThemePreference;
  onChange: (preference: ThemePreference) => void;
}) {
  return (
    <label className="theme-select">
      <SunMoon size={16} aria-hidden="true" />
      <span className="theme-caption">Tema</span>
      <select
        aria-label="Tema"
        value={preference}
        onChange={(event) => onChange(themePreferenceFrom(event.target.value))}
      >
        <option value="system">Sistema</option>
        <option value="light">Claro</option>
        <option value="dark">Escuro</option>
      </select>
    </label>
  );
}
