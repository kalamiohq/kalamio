// Browser-bar colours; these match the page background in each theme (--c-white).
// index.html's pre-paint script repeats them, since it runs before any module loads.
export const THEME_COLORS = { light: "#FCFCFA", dark: "#1F1F1E" };

// Dark is the default theme (no data-theme attribute); light is data-theme="light".
// See src/index.css and the "Use the theme tokens" note in AGENTS.md.
export const applyTheme = (theme) => {
    const isLight = theme === "light";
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
};
