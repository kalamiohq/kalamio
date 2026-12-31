import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";

vi.mock("../App", async () => {
    const { createContext } = await import("react");
    return { UserContext: createContext({ userAuth: {} }) };
});

vi.mock("@tanstack/react-query", () => ({
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

vi.mock("../hooks/queries", () => ({
    useCollectionDetail: () => ({
        data: {
            collection: {
                title: "Reading list",
                description: "Saved articles",
                visibility: "public",
                is_owner: true,
                owner: { personal_info: { username: "reader", fullname: "Reader" } },
                total_articles: 0,
            },
            articles: [],
        },
        isLoading: false,
    }),
}));

import CollectionPage from "./collection.page";

describe("collection editing", () => {
    it("restores saved values when reopening after canceling", async () => {
        const user = userEvent.setup();
        render(
            <MemoryRouter initialEntries={["/collection/example"]}>
                <Routes>
                    <Route path="/collection/:collectionId" element={<CollectionPage />} />
                </Routes>
            </MemoryRouter>
        );

        await user.click(screen.getByRole("button", { name: /edit/i }));
        await user.clear(screen.getByPlaceholderText("Collection title"));
        await user.type(screen.getByPlaceholderText("Collection title"), "Unsaved title");
        await user.clear(screen.getByPlaceholderText("Description (optional)"));
        await user.type(screen.getByPlaceholderText("Description (optional)"), "Unsaved description");
        await user.click(screen.getByRole("button", { name: /public/i }));
        await user.click(screen.getByRole("button", { name: /private/i }));
        await user.click(screen.getByRole("button", { name: /cancel/i }));
        await user.click(screen.getByRole("button", { name: /edit/i }));

        expect(screen.getByPlaceholderText("Collection title")).toHaveValue("Reading list");
        expect(screen.getByPlaceholderText("Description (optional)")).toHaveValue("Saved articles");
        expect(screen.getByRole("button", { name: /public/i })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /private/i })).not.toBeInTheDocument();
    });
});
