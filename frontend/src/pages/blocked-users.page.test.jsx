import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { blockMutate } = vi.hoisted(() => ({ blockMutate: vi.fn() }));

vi.mock("../common/usePageTitle", () => ({ default: vi.fn() }));
vi.mock("../common/page-animation", () => ({ default: ({ children }) => children }));
vi.mock("../hooks/queries", () => ({
    useBlockedUsers: () => ({
        data: {
            users: [{
                blocked: {
                    _id: "user-2",
                    personal_info: { fullname: "Grace Hopper", username: "grace", profile_img: "" },
                },
                blockedAt: "2026-12-01T00:00:00.000Z",
            }],
        },
        isLoading: false,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetchingNextPage: false,
    }),
}));
vi.mock("../hooks/mutations", () => ({
    useBlockAction: () => ({ mutate: blockMutate }),
}));

import BlockedUsersPage from "./blocked-users.page";

const dialog = () => screen.getByText("Unblock @grace?").closest(".confirm-modal");

describe("unblock confirmation", () => {
    let confirmSpy;

    beforeEach(() => {
        blockMutate.mockReset();
        confirmSpy = vi.spyOn(window, "confirm");
    });

    afterEach(() => confirmSpy.mockRestore());

    it("asks with Kalamio's dialog and does nothing when canceled", async () => {
        render(<BlockedUsersPage />);

        fireEvent.click(screen.getByRole("button", { name: "Unblock" }));
        expect(dialog()).toBeInTheDocument();

        fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

        expect(screen.queryByText("Unblock @grace?")).not.toBeInTheDocument();
        expect(blockMutate).not.toHaveBeenCalled();
        expect(confirmSpy).not.toHaveBeenCalled();
    });

    it("unblocks the user after confirming", async () => {
        render(<BlockedUsersPage />);

        fireEvent.click(screen.getByRole("button", { name: "Unblock" }));
        fireEvent.click(within(dialog()).getByRole("button", { name: "Unblock" }));

        expect(screen.queryByText("Unblock @grace?")).not.toBeInTheDocument();
        expect(blockMutate).toHaveBeenCalledWith(
            { userId: "user-2", action: "unblock" },
            expect.any(Object),
        );
        expect(confirmSpy).not.toHaveBeenCalled();
    });
});
