import { useContext, useEffect, useRef, useState } from "react";
import { ThemeContext } from "../App";
import { THEME_OPTIONS, getSavedTheme, normalizeTheme, saveTheme } from "../common/theme";
import { useTranslation } from "react-i18next";
import Icon from "./Icon";

const ThemeSwitcher = ({
    variant = "menu",
    triggerClassName = "",
    iconClassName = "",
    className = "",
    showLabels = false,
    onSelect = null,
}) => {
    const { t } = useTranslation();
    const label = (opt) => t(`theme.${opt.value}`);
    const context = useContext(ThemeContext);
    const theme = normalizeTheme(context?.theme ?? getSavedTheme());
    const activeIndex = Math.max(0, THEME_OPTIONS.findIndex((opt) => opt.value === theme));
    const currentOption = THEME_OPTIONS[activeIndex] || THEME_OPTIONS[0];

    const [open, setOpen] = useState(false);
    const containerRef = useRef(null);
    const triggerRef = useRef(null);
    const optionRefs = useRef([]);

    useEffect(() => {
        if (!open) return;

        // Move focus into the menu when opened (menu-button APG pattern).
        optionRefs.current[activeIndex]?.focus();

        const handlePointerDown = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                e.preventDefault();
                setOpen(false);
                triggerRef.current?.focus();
            }
        };

        document.addEventListener("mousedown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("mousedown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const handleSelect = (nextTheme) => {
        if (typeof context?.setTheme === "function") {
            context.setTheme(nextTheme);
        } else {
            saveTheme(nextTheme);
        }
        onSelect?.(nextTheme);
    };

    const getNextIndex = (index, key) => {
        const count = THEME_OPTIONS.length;
        if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % count;
        if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + count) % count;
        if (key === "Home") return 0;
        if (key === "End") return count - 1;
        return null;
    };

    const handleRadioKeyDown = (e, index) => {
        const nextIndex = getNextIndex(index, e.key);
        if (nextIndex === null) return;
        e.preventDefault();
        const nextOption = THEME_OPTIONS[nextIndex];
        handleSelect(nextOption.value);
        optionRefs.current[nextIndex]?.focus();
    };

    const handleMenuKeyDown = (e, index) => {
        if (e.key === "Tab") {
            setOpen(false);
            return;
        }
        if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Home" || e.key === "End") {
            const nextIndex = getNextIndex(index, e.key);
            if (nextIndex !== null) {
                e.preventDefault();
                optionRefs.current[nextIndex]?.focus();
            }
        }
    };

    if (variant === "segmented") {
        return (
            <div
                role="radiogroup"
                aria-label={t("common.theme")}
                className={`inline-flex items-center rounded-full bg-grey p-1 border border-[rgb(var(--c-border)/0.6)] ${className}`.trim()}
            >
                {THEME_OPTIONS.map((opt, index) => {
                    const active = opt.value === theme;
                    return (
                        <button
                            key={opt.value}
                            ref={(el) => { optionRefs.current[index] = el; }}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={label(opt)}
                            title={label(opt)}
                            tabIndex={active ? 0 : -1}
                            onClick={() => handleSelect(opt.value)}
                            onKeyDown={(e) => handleRadioKeyDown(e, index)}
                            className={`flex items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                                active
                                    ? "bg-white text-black shadow-sm"
                                    : "text-dark-grey hover:text-black"
                            }`}
                        >
                            <Icon name={opt.icon} className="text-[16px]" />
                            {showLabels && <span>{label(opt)}</span>}
                        </button>
                    );
                })}
            </div>
        );
    }

    return (
        <div className={`relative ${className}`.trim()} ref={containerRef}>
            <button
                ref={triggerRef}
                type="button"
                className={triggerClassName}
                onClick={() => setOpen((prev) => !prev)}
                aria-label={`${t("common.theme")}: ${label(currentOption)}`}
                aria-haspopup="menu"
                aria-expanded={open}
            >
                <Icon name={currentOption.icon} className={iconClassName} />
            </button>

            {open && (
                <div
                    role="menu"
                    aria-label={t("common.theme")}
                    className="absolute right-0 top-full mt-2 z-50 min-w-[144px] rounded-[14px] border border-[rgb(var(--c-border))] bg-[rgb(var(--c-surface))] p-1.5 shadow-xl"
                >
                    {THEME_OPTIONS.map((opt, index) => {
                        const active = opt.value === theme;
                        return (
                            <button
                                key={opt.value}
                                ref={(el) => { optionRefs.current[index] = el; }}
                                type="button"
                                role="menuitemradio"
                                aria-checked={active}
                                tabIndex={active ? 0 : -1}
                                onClick={() => {
                                    handleSelect(opt.value);
                                    setOpen(false);
                                    triggerRef.current?.focus();
                                }}
                                onKeyDown={(e) => handleMenuKeyDown(e, index)}
                                className={`flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-[14px] transition-colors cursor-pointer ${
                                    active
                                        ? "bg-grey text-black font-medium"
                                        : "text-black hover:bg-grey/70"
                                }`}
                            >
                                <Icon name={opt.icon} className="text-[18px] text-dark-grey" />
                                <span>{label(opt)}</span>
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
