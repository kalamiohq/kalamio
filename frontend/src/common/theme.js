import { lookInSession, storeInSession } from "./session";

// Browser-bar colours; these match the page background in each theme (--c-white).
// index.html's pre-paint script repeats them, since it runs before any module loads.
export const THEME_COLORS = { light: "#FCFCFA", dark: "#1F1F1E" };

export const DEFAULT_THEME = "system";

export const THEME_OPTIONS = [
    { value: "system", label: "System", icon: "laptop" },
    { value: "light", label: "Light", icon: "light_mode" },
    { value: "dark", label: "Dark", icon: "dark_mode" },
];

export const normalizeTheme = (theme) => {
    return theme === "light" || theme === "dark" || theme === "system"
        ? theme
        : DEFAULT_THEME;
};

export const getSystemTheme = () => {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    return "dark";
};

export const resolveTheme = (theme) => {
    const mode = normalizeTheme(theme);
    return mode === "system" ? getSystemTheme() : mode;
};

export const getSavedTheme = () => {
    try {
        return normalizeTheme(lookInSession("theme"));
    } catch {
        return DEFAULT_THEME;
    }
};

// Dark is the default theme (no data-theme attribute); light is data-theme="light".
// See src/index.css and the "Use the theme tokens" note in AGENTS.md.
export const applyTheme = (theme) => {
    const resolved = resolveTheme(theme);
    const isLight = resolved === "light";
    const root = document.documentElement;

    if (isLight) {
        root.setAttribute("data-theme", "light");
    } else {
        root.removeAttribute("data-theme");
    }

    let meta = document.head.querySelector('meta[name="theme-color"]');
    if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("name", "theme-color");
        document.head.appendChild(meta);
    }
    meta.setAttribute("content", isLight ? THEME_COLORS.light : THEME_COLORS.dark);
    return resolved;
};

export const saveTheme = (theme) => {
    const mode = normalizeTheme(theme);
    try {
        storeInSession("theme", mode);
    } catch {
        // Ignore storage errors (e.g. private browsing / quota)
    }
    applyTheme(mode);
    return mode;
};

export const subscribeToSystemTheme = (onChange) => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
    }
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const handler = () => onChange(media.matches ? "light" : "dark");
    if (typeof media.addEventListener === "function") {
        media.addEventListener("change", handler);
        return () => media.removeEventListener("change", handler);
    }
    if (typeof media.addListener === "function") {
        media.addListener(handler);
        return () => media.removeListener(handler);
    }
    return () => {};
};
