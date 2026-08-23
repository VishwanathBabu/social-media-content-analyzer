"use client";

import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

/**
 * The theme lives in an external system (a DOM class + localStorage), not
 * in React state — this component only reflects it. `useSyncExternalStore`
 * is the React-recommended way to read external, mutable state like this:
 * unlike `useState` + `useEffect`, it has no "read the real value after
 * mount" render, so there's no synchronous `setState`-in-effect to trigger
 * cascading renders, and it handles the server/client snapshot mismatch
 * (the class is applied by the inline `<head>` script before hydration)
 * without a hydration-warning-suppressing placeholder render.
 */
const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function getSnapshot(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/**
 * The server has no DOM/localStorage, so it can't know the real theme.
 * `useSyncExternalStore` is specifically designed to reconcile this: React
 * uses this value for the server-rendered HTML and the first client
 * render, then immediately re-renders with the real `getSnapshot()` value
 * — the standard pattern for values (like a theme) that only the client
 * can determine.
 */
function getServerSnapshot(): Theme {
  return "light";
}

function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    window.localStorage.setItem("theme", theme);
  } catch {
    // Ignore write failures (e.g. storage disabled) — the toggle still
    // works for the rest of the session via the DOM class.
  }
  listeners.forEach((listener) => listener());
}

/**
 * A true sliding pill switch (not just an icon button), with the active
 * theme's name always rendered as visible text next to it.
 *
 * The switch is driven directly from the `theme` snapshot (via conditional
 * classes) rather than Tailwind's `peer-*` variant: the sliding "thumb" is
 * nested inside the track span, and CSS's `~` general sibling combinator
 * (which `peer-*` relies on) only matches direct siblings of the marked
 * `.peer` element, not descendants of a later sibling — so a nested thumb's
 * `peer-checked:` classes wouldn't actually fire. Driving the classes from
 * React state sidesteps that entirely (same approach used for the emoji
 * toggle in app/page.tsx).
 */
export default function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const isDark = theme === "dark";

  const toggleTheme = () => {
    setTheme(isDark ? "light" : "dark");
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      role="switch"
      aria-checked={isDark}
      aria-label="Toggle dark mode"
      className="flex items-center gap-2.5 rounded-full border-2 border-slate-900 bg-white px-3 py-1.5 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:border-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 dark:focus-visible:ring-offset-slate-900"
    >
      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
        {isDark ? "Dark Mode" : "Light Mode"}
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 transition-colors ${
          isDark
            ? "border-indigo-400 bg-indigo-500"
            : "border-slate-900 bg-slate-200"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            isDark ? "translate-x-5" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}
