import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("../App", async () => {
    const { createContext } = await import("react");
    return { UserContext: createContext({ userAuth: { username: "reader" } }) };
});

vi.mock("../common/usePageTitle", () => ({ default: vi.fn() }));
vi.mock("../common/page-animation", () => ({ default: ({ children }) => children }));
vi.mock("../hooks/queries", () => ({
    useUserCollections: () => ({ data: [], isLoading: false }),
}));
vi.mock("../hooks/mutations", () => ({
    useCreateCollection: () => ({ mutate: vi.fn(), isPending: false }),
    useDeleteCollection: () => ({ mutate: vi.fn() }),
}));

import BookmarksPage from "./bookmarks.page";

describe("collection creation form", () => {
    it("discards the title and visibility when canceled", async () => {
        const user = userEvent.setup();
        render(<BookmarksPage />);

        await user.click(screen.getByRole("button", { name: /new collection/i }));
        await user.type(screen.getByPlaceholderText("Collection name..."), "Reading list");
        await user.click(screen.getByRole("button", { name: /private/i }));
        await user.click(screen.getByRole("button", { name: /public/i }));
        await user.click(screen.getByRole("button", { name: /cancel/i }));
        await user.click(screen.getByRole("button", { name: /new collection/i }));

        expect(screen.getByPlaceholderText("Collection name...")).toHaveValue("");
        expect(screen.getByRole("button", { name: /private/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^create$/i })).toBeDisabled();
    });
});
