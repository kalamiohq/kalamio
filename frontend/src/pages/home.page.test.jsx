import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../App", async () => {
    const { createContext } = await import("react");
    return { UserContext: createContext({ userAuth: { access_token: null, profile_img: "" } }) };
});

const emptyFeed = { data: { blogs: [] }, isLoading: false, isError: false, hasNextPage: false };

vi.mock("../hooks/queries", () => ({
    useLatestBlogs: () => emptyFeed,
    useCategoryBlogs: () => emptyFeed,
    useFollowingFeed: () => emptyFeed,
    useTrendingBlogs: () => ({ data: [], isLoading: false }),
}));

vi.mock("../components/right-sidebar.component", () => ({ default: () => null }));
vi.mock("../components/text-post-composer.component", () => ({ default: () => null }));
vi.mock("../components/blog-post.component", () => ({ default: () => null }));
vi.mock("../components/text-post-card.component", () => ({ default: () => null }));

import HomePage from "./home.page.jsx";

let resizeObserverCallbacks = [];
let reducedMotionMatches = false;

const setScrollMetrics = (el, { scrollLeft = 0, clientWidth = 400, scrollWidth = 400 }) => {
    Object.defineProperty(el, "scrollLeft", { configurable: true, writable: true, value: scrollLeft });
    Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
    Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
};

const renderHomePage = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <MemoryRouter>
                <HomePage />
            </MemoryRouter>
        </QueryClientProvider>,
    );

describe("HomePage topic tabs overflow", () => {
    beforeEach(() => {
        resizeObserverCallbacks = [];
        reducedMotionMatches = false;
        window.matchMedia = (query) => ({
            matches: query === "(prefers-reduced-motion: reduce)" ? reducedMotionMatches : false,
            addEventListener() {},
            removeEventListener() {},
            addListener() {},
            removeListener() {},
        });
        window.ResizeObserver = class {
            constructor(cb) {
                resizeObserverCallbacks.push(cb);
            }
            observe() {}
            disconnect() {}
        };
        window.scrollTo = () => {};
    });

    afterEach(cleanup);

    it("hides arrows and overflow fades when all tabs fit", () => {
        const { container } = renderHomePage();
        const scroller = container.querySelector(".category-tabs__scroll");

        setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 800, scrollWidth: 800 });
        act(() => {
            fireEvent(window, new Event("resize"));
        });

        expect(scroller).not.toHaveClass("is-overflow-left", "is-overflow-right");
        expect(screen.queryByRole("button", { name: "Scroll topics left" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Scroll topics right" })).not.toBeInTheDocument();
    });

    it("shows right arrow at start, both in middle, and only left at the far right", () => {
        const { container } = renderHomePage();
        const scroller = container.querySelector(".category-tabs__scroll");

        setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 400, scrollWidth: 800 });
        act(() => {
            fireEvent(window, new Event("resize"));
        });

        expect(scroller).toHaveClass("is-overflow-right");
        expect(scroller).not.toHaveClass("is-overflow-left");
        expect(screen.queryByRole("button", { name: "Scroll topics left" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Scroll topics right" })).toBeInTheDocument();

        // Scroll to middle (e.g. via native touch/trackpad scroll)
        scroller.scrollLeft = 150;
        act(() => {
            fireEvent.scroll(scroller);
        });

        expect(scroller).toHaveClass("is-overflow-left", "is-overflow-right");
        expect(screen.getByRole("button", { name: "Scroll topics left" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Scroll topics right" })).toBeInTheDocument();

        // Scroll to far right
        scroller.scrollLeft = 400;
        act(() => {
            fireEvent.scroll(scroller);
        });

        expect(scroller).toHaveClass("is-overflow-left");
        expect(scroller).not.toHaveClass("is-overflow-right");
        expect(screen.getByRole("button", { name: "Scroll topics left" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Scroll topics right" })).not.toBeInTheDocument();
    });

    it("scrolls horizontally when clicking arrows and respects reduced motion", async () => {
        const user = userEvent.setup();
        const { container } = renderHomePage();
        const scroller = container.querySelector(".category-tabs__scroll");

        const scrollBySpy = vi.fn(({ left }) => {
            scroller.scrollLeft = Math.max(0, Math.min(400, scroller.scrollLeft + left));
            fireEvent.scroll(scroller);
        });
        scroller.scrollBy = scrollBySpy;

        setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 400, scrollWidth: 800 });
        act(() => {
            fireEvent(window, new Event("resize"));
        });

        await user.click(screen.getByRole("button", { name: "Scroll topics right" }));
        expect(scrollBySpy).toHaveBeenCalledWith({ left: 240, behavior: "smooth" });
        expect(scroller.scrollLeft).toBe(240);

        reducedMotionMatches = true;
        await user.click(screen.getByRole("button", { name: "Scroll topics left" }));
        expect(scrollBySpy).toHaveBeenLastCalledWith({ left: -240, behavior: "auto" });
        expect(scroller.scrollLeft).toBe(0);
    });

    it("updates overflow state on ResizeObserver resize and preserves tab navigation", async () => {
        const user = userEvent.setup();
        const { container } = renderHomePage();
        const scroller = container.querySelector(".category-tabs__scroll");

        setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 800, scrollWidth: 800 });
        act(() => {
            resizeObserverCallbacks.forEach((cb) => cb());
        });
        expect(screen.queryByRole("button", { name: "Scroll topics right" })).not.toBeInTheDocument();

        setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 350, scrollWidth: 800 });
        act(() => {
            resizeObserverCallbacks.forEach((cb) => cb());
        });
        expect(screen.getByRole("button", { name: "Scroll topics right" })).toBeInTheDocument();

        const techTab = screen.getByRole("button", { name: "Technology" });
        await user.click(techTab);
        expect(techTab).toHaveClass("active");
    });

    it("supports keyboard focus and activation on scroll arrow buttons", async () => {
        const user = userEvent.setup();
        const { container } = renderHomePage();
        const scroller = container.querySelector(".category-tabs__scroll");

        scroller.scrollBy = vi.fn(({ left }) => {
            scroller.scrollLeft += left;
            fireEvent.scroll(scroller);
        });

        setScrollMetrics(scroller, { scrollLeft: 100, clientWidth: 400, scrollWidth: 800 });
        act(() => {
            fireEvent(window, new Event("resize"));
        });

        const leftArrow = screen.getByRole("button", { name: "Scroll topics left" });
        const rightArrow = screen.getByRole("button", { name: "Scroll topics right" });
        expect(leftArrow).toHaveAttribute("type", "button");
        expect(rightArrow).toHaveAttribute("type", "button");

        leftArrow.focus();
        expect(leftArrow).toHaveFocus();
        await user.keyboard("{Enter}");
        expect(scroller.scrollBy).toHaveBeenCalledWith({ left: -240, behavior: "smooth" });
    });

    it("moves focus to the last topic tab when the focused right arrow reaches the end", async () => {
        const user = userEvent.setup();
        const { container } = renderHomePage();
        const scroller = container.querySelector(".category-tabs__scroll");

        scroller.scrollBy = vi.fn(({ left }) => {
            scroller.scrollLeft = Math.min(400, scroller.scrollLeft + left);
            fireEvent.scroll(scroller);
        });

        setScrollMetrics(scroller, { scrollLeft: 200, clientWidth: 400, scrollWidth: 800 });
        act(() => {
            fireEvent(window, new Event("resize"));
        });

        const rightArrow = screen.getByRole("button", { name: "Scroll topics right" });
        rightArrow.focus();
        expect(rightArrow).toHaveFocus();

        await user.keyboard("{Enter}");

        expect(screen.queryByRole("button", { name: "Scroll topics right" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Fitness" })).toHaveFocus();
    });

    it("moves focus to the first topic tab when the focused left arrow reaches the beginning", async () => {
        const user = userEvent.setup();
        const { container } = renderHomePage();
        const scroller = container.querySelector(".category-tabs__scroll");

        scroller.scrollBy = vi.fn(({ left }) => {
            scroller.scrollLeft = Math.max(0, scroller.scrollLeft + left);
            fireEvent.scroll(scroller);
        });

        setScrollMetrics(scroller, { scrollLeft: 200, clientWidth: 400, scrollWidth: 800 });
        act(() => {
            fireEvent(window, new Event("resize"));
        });

        const leftArrow = screen.getByRole("button", { name: "Scroll topics left" });
        leftArrow.focus();
        expect(leftArrow).toHaveFocus();

        await user.keyboard("{Enter}");

        expect(screen.queryByRole("button", { name: "Scroll topics left" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "For You" })).toHaveFocus();
    });

    it("does not steal focus when an unfocused arrow disappears at a scroll boundary", () => {
        const { container } = renderHomePage();
        const scroller = container.querySelector(".category-tabs__scroll");

        setScrollMetrics(scroller, { scrollLeft: 100, clientWidth: 400, scrollWidth: 800 });
        act(() => {
            fireEvent(window, new Event("resize"));
        });

        const moneyTab = screen.getByRole("button", { name: "Money" });
        moneyTab.focus();
        expect(moneyTab).toHaveFocus();

        scroller.scrollLeft = 400;
        act(() => {
            fireEvent.scroll(scroller);
        });
        expect(screen.queryByRole("button", { name: "Scroll topics right" })).not.toBeInTheDocument();
        expect(moneyTab).toHaveFocus();

        scroller.scrollLeft = 0;
        act(() => {
            fireEvent.scroll(scroller);
        });
        expect(screen.queryByRole("button", { name: "Scroll topics left" })).not.toBeInTheDocument();
        expect(moneyTab).toHaveFocus();
    });
});
