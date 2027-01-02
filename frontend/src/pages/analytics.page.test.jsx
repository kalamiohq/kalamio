import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

const analytics = vi.hoisted(() => ({ data: null }));

vi.mock("../common/usePageTitle", () => ({ default: vi.fn() }));
vi.mock("../common/page-animation", () => ({ default: ({ children }) => children }));
vi.mock("../hooks/queries", () => ({
    useAnalytics: () => ({ data: analytics.data, isLoading: false, isError: false }),
}));

import AnalyticsPage from "./analytics.page";

const MONTHS = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"];

const renderWithCounts = (counts) => {
    analytics.data = {
        overview: { total_posts: 1, total_followers: 3 },
        topPosts: [],
        growth: MONTHS.map((month, i) => ({ month, count: counts[i] })),
    };
    return render(<AnalyticsPage />, { wrapper: MemoryRouter });
};

describe("follower growth chart", () => {
    it("is hidden when every month is 0", () => {
        renderWithCounts([0, 0, 0, 0, 0, 0]);

        expect(screen.queryByRole("heading", { name: /follower growth/i })).not.toBeInTheDocument();
    });

    it("labels all six months and scales the bars", () => {
        const { container } = renderWithCounts([0, 0, 2, 0, 4, 0]);

        for (const label of ["Aug '26", "Sep '26", "Oct '26", "Nov '26", "Dec '26", "Jan '27"]) {
            expect(screen.getByText(label)).toBeInTheDocument();
        }

        const bars = [...container.querySelectorAll(".analytics__growth-bar")];
        expect(bars.map((bar) => bar.style.height)).toEqual(["0%", "0%", "50%", "0%", "100%", "0%"]);
        // Only empty months override the class's minimum height.
        expect(bars.map((bar) => bar.style.minHeight !== "")).toEqual([true, true, false, true, false, true]);
    });
});
