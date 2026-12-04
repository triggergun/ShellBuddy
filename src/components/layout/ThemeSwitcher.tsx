import { useEffect, useRef, useState } from "react";
import { useSessionStore } from "../../stores/sessionStore";
import type { ThemeMode } from "../../types";

const THEMES: { value: ThemeMode; label: string; icon: string }[] = [
  { value: "dark", label: "Dark+ 深色", icon: "🌙" },
  { value: "light", label: "Light+ 浅色", icon: "☀" },
  { value: "midnight", label: "Midnight 午夜", icon: "🌌" },
];

/** 主题切换器：VSCode 风格下拉菜单 */
export function ThemeSwitcher() {
  const theme = useSessionStore((s) => s.theme);
  const setTheme = useSessionStore((s) => s.setTheme);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div className="theme-switch" ref={ref}>
      <button className="theme-btn" title="切换主题" onClick={() => setOpen((v) => !v)}>
        {THEMES.find((t) => t.value === theme)?.icon ?? "🌙"}
      </button>
      {open && (
        <div className="theme-menu">
          {THEMES.map((t) => (
            <button
              key={t.value}
              className={`theme-menu-item${theme === t.value ? " active" : ""}`}
              onClick={() => {
                setTheme(t.value);
                setOpen(false);
              }}
            >
              <span>{t.icon}</span> {t.label}
              {theme === t.value && <span className="check">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
