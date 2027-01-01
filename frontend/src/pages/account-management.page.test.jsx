import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiPost, setUserAuth } = vi.hoisted(() => ({
    apiPost: vi.fn(),
    setUserAuth: vi.fn(),
}));

vi.mock("../App", async () => {
    const { createContext } = await import("react");
    return {
        UserContext: createContext({
            userAuth: { username: "reader", access_token: "token" },
            setUserAuth,
        }),
    };
});
vi.mock("../common/usePageTitle", () => ({ default: vi.fn() }));
vi.mock("../common/page-animation", () => ({ default: ({ children }) => children }));
vi.mock("../common/api", () => ({ default: { post: (...args) => apiPost(...args) } }));
vi.mock("../common/session", () => ({ removeFromSession: vi.fn() }));
vi.mock("react-hot-toast", () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import AccountManagementPage from "./account-management.page";

const dialogWithTitle = (title) => screen.getByText(title).closest(".confirm-modal");

const calledPaths = () => apiPost.mock.calls.map(([path]) => path);

describe("account confirmation dialogs", () => {
    let confirmSpy;

    beforeEach(() => {
        apiPost.mockReset();
        setUserAuth.mockReset();
        apiPost.mockImplementation((path) => {
            if (path === "/settings/account-status") {
                return Promise.resolve({ data: { account_status: { status: "active" }, google_auth: true } });
            }
            return Promise.resolve({ data: { message: "Scheduled" } });
        });
        confirmSpy = vi.spyOn(window, "confirm");
    });

    afterEach(() => confirmSpy.mockRestore());

    it("does not deactivate when the dialog is canceled", async () => {
        render(<AccountManagementPage />);

        fireEvent.click(await screen.findByRole("button", { name: /deactivate account/i }));
        const dialog = dialogWithTitle("Deactivate your account?");
        fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

        expect(screen.queryByText("Deactivate your account?")).not.toBeInTheDocument();
        expect(calledPaths()).not.toContain("/settings/deactivate-account");
        expect(confirmSpy).not.toHaveBeenCalled();
    });

    it("deactivates after confirming", async () => {
        render(<AccountManagementPage />);

        fireEvent.click(await screen.findByRole("button", { name: /deactivate account/i }));
        const dialog = dialogWithTitle("Deactivate your account?");
        fireEvent.click(within(dialog).getByRole("button", { name: "Deactivate" }));

        expect(calledPaths()).toContain("/settings/deactivate-account");
        expect(confirmSpy).not.toHaveBeenCalled();
    });

    it("does not delete when the dialog is canceled", async () => {
        render(<AccountManagementPage />);

        fireEvent.click(await screen.findByRole("button", { name: /delete my account/i }));
        const dialog = dialogWithTitle("DELETE your account?");
        fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

        expect(screen.queryByText("DELETE your account?")).not.toBeInTheDocument();
        expect(calledPaths()).not.toContain("/settings/delete-account");
    });

    it("schedules deletion after confirming in the danger dialog", async () => {
        render(<AccountManagementPage />);

        fireEvent.click(await screen.findByRole("button", { name: /delete my account/i }));
        const dialog = dialogWithTitle("DELETE your account?");
        const confirmButton = within(dialog).getByRole("button", { name: "Delete" });
        expect(confirmButton).toHaveClass("confirm-modal__btn--danger");
        fireEvent.click(confirmButton);

        expect(apiPost).toHaveBeenCalledWith("/settings/delete-account", { reason: "" });
        expect(confirmSpy).not.toHaveBeenCalled();
    });
});
