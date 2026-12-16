import { useContext, useEffect, useRef, useState } from "react";
import { ThemeContext } from "../App";
import { THEME_OPTIONS, getSavedTheme, normalizeTheme, saveTheme } from "../common/theme";
import Icon from "./Icon";

const ThemeSwitcher = ({
    variant = "menu",
    triggerClassName = "",
    iconClassName = "",
    className = "",
    showLabels = false,
    onSelect = null,
}) => {
    const context = useContext(ThemeContext);
    const theme = normalizeTheme(context?.theme ?? getSavedTheme());
    const currentOption = THEME_OPTIONS.find((opt) => opt.value === theme) || THEME_OPTIONS[0];

    const [open, setOpen] = useState(false);
    const containerRef = useRef(null);

    useEffect(() => {
        if (!open) return;

        const handlePointerDown = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setOpen(false);
            }
        };

        document.addEventListener("mousedown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("mousedown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [open]);

    const handleSelect = (nextTheme) => {
        if (typeof context?.setTheme === "function") {
            context.setTheme(nextTheme);
        } else {
            saveTheme(nextTheme);
        }
        onSelect?.(nextTheme);
    };

    if (variant === "segmented") {
        return (
            <div
                role="radiogroup"
                aria-label="Theme"
                className={`inline-flex items-center rounded-full bg-grey p-1 border border-[rgb(var(--c-border)/0.6)] ${className}`.trim()}
            >
                {THEME_OPTIONS.map((opt) => {
                    const active = opt.value === theme;
                    return (
                        <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={opt.label}
                            title={opt.label}
                            onClick={() => handleSelect(opt.value)}
                            className={`flex items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                                active
                                    ? "bg-white text-black shadow-sm"
                                    : "text-dark-grey hover:text-black"
                            }`}
                        >
                            <Icon name={opt.icon} className="text-[16px]" />
                            {showLabels && <span>{opt.label}</span>}
                        </button>
                    );
                })}
            </div>
        );
    }

    return (
        <div className={`relative ${className}`.trim()} ref={containerRef}>
            <button
                type="button"
                className={triggerClassName}
                onClick={() => setOpen((prev) => !prev)}
                aria-label={`Theme: ${currentOption.label}`}
                aria-haspopup="menu"
                aria-expanded={open}
            >
                <Icon name={currentOption.icon} className={iconClassName} />
            </button>

            {open && (
                <div
                    role="menu"
                    aria-label="Theme"
                    className="absolute right-0 top-full mt-2 z-50 min-w-[144px] rounded-[14px] border border-[rgb(var(--c-border))] bg-[rgb(var(--c-surface))] p-1.5 shadow-xl"
                >
                    {THEME_OPTIONS.map((opt) => {
                        const active = opt.value === theme;
                        return (
                            <button
                                key={opt.value}
                                type="button"
                                role="menuitemradio"
                                aria-checked={active}
                                onClick={() => {
                                    handleSelect(opt.value);
                                    setOpen(false);
                                }}
                                className={`flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-[14px] transition-colors cursor-pointer ${
                                    active
                                        ? "bg-grey text-black font-medium"
                                        : "text-black hover:bg-grey/70"
                                }`}
                            >
                                <Icon name={opt.icon} className="text-[18px] text-dark-grey" />
                                <span>{opt.label}</span>
                                {active && <Icon name="check" className="text-[16px] ml-auto text-kalamio-text" />}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default ThemeSwitcher;
