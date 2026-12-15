import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { UserContext } from "../App";
import { API } from "../test/msw/handlers";
import { server } from "../test/msw/server";
import i18n from "../i18n";
import MobileTopBar from "./mobile-top-bar.component";

const activeClients = [];

const renderTopBar = (userAuth = {}, initialEntry = "/") => {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });

    activeClients.push(queryClient);

    return {
        queryClient,
        ...render(
            <QueryClientProvider client={queryClient}>
                <UserContext.Provider
                    value={{ userAuth, setUserAuth: () => {} }}
                >
                    <MemoryRouter
                        initialEntries={[initialEntry]}
                        future={{
                            v7_startTransition: true,
                            v7_relativeSplatPath: true,
                        }}
                    >
                        <MobileTopBar />
                    </MemoryRouter>
                </UserContext.Provider>
            </QueryClientProvider>,
        ),
    };
};

afterEach(async () => {
    cleanup();

    await act(async () => {
        await i18n.changeLanguage("en");
    });

    while (activeClients.length) {
        activeClients.pop().clear();
    }
});

describe("MobileTopBar", () => {
    it("shows a Sign in link to /signin instead of the notifications bell when signed out", () => {
        const { container } = renderTopBar({ access_token: null });

        const signInLink = screen.getByRole("link", { name: "Sign in" });
        expect(signInLink).toHaveAttribute("href", "/signin");
        expect(signInLink).toHaveClass("btn-dark");
        expect(
            screen.queryByRole("link", { name: "Notifications" }),
        ).toBeNull();
        expect(container.querySelector(".lucide-bell")).toBeNull();
        expect(container.querySelector(".notification-badge")).toBeNull();
        expect(
            screen.getByRole("button", { name: "Open search" }),
        ).toBeInTheDocument();
    });

    it("shows a labeled Notifications link and uses default GET /new-notification handler when signed in", async () => {
        const { container, queryClient } = renderTopBar({
            access_token: "test-token",
        });

        const notificationsLink = screen.getByRole("link", {
            name: "Notifications",
        });

        expect(notificationsLink).toHaveAttribute(
            "href",
            "/dashboard/notifications",
        );
        expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
        expect(container.querySelector(".lucide-bell")).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Open search" }),
        ).toBeInTheDocument();

        await waitFor(() => {
            expect(queryClient.isFetching()).toBe(0);
        });

        expect(container.querySelector(".notification-badge")).toBeNull();
    });

    it("shows the unread badge when GET /new-notification reports unread notifications", async () => {
        server.use(
            http.get(`${API}/new-notification`, () =>
                HttpResponse.json({ new_notification_available: true }),
            ),
        );

        const { container } = renderTopBar({ access_token: "test-token" });

        expect(
            screen.getByRole("link", { name: "Notifications" }),
        ).toHaveAttribute("href", "/dashboard/notifications");

        await waitFor(() => {
            expect(
                container.querySelector(".notification-badge"),
            ).toBeInTheDocument();
        });
    });

    it("keeps the search action working when signed out", async () => {
        const user = userEvent.setup();
        renderTopBar({});

        await user.click(screen.getByRole("button", { name: "Open search" }));

        expect(
            await screen.findByPlaceholderText("Search"),
        ).toBeInTheDocument();
    });

    it("shows the Hindi My Blogs title on the blogs page", async () => {
        await act(async () => {
            await i18n.changeLanguage("hi");
        });

        renderTopBar({ access_token: "test-token" }, "/dashboard/blogs");

        expect(
            await screen.findByRole("button", { name: "मेरे ब्लॉग" }),
        ).toBeInTheDocument();
    });
});
