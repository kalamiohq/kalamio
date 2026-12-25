import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UserContext } from "../App";
import { API } from "../test/msw/handlers";
import { server } from "../test/msw/server";
import i18n from "../i18n";
import BottomTabBar from "./bottom-tab-bar.component";
import userEvent from "@testing-library/user-event";
import { queryKeys } from "../common/queryKeys";

const renderBottomTabBar = () => {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false },
        },
    });

    server.use(
        http.post(`${API}/messages/unread-total`, () =>
            HttpResponse.json({ unread_total: 0 }),
        ),
    );

        const result = render(
        <QueryClientProvider client={queryClient}>
            <UserContext.Provider
                value={{
                    userAuth: { access_token: "test-token" },
                    setUserAuth: () => {},
                }}
            >
                <MemoryRouter
                    initialEntries={["/"]}
                    future={{
                        v7_startTransition: true,
                        v7_relativeSplatPath: true,
                    }}
                >
                    <BottomTabBar />
                </MemoryRouter>
            </UserContext.Provider>
        </QueryClientProvider>,
    );

    return { ...result, queryClient };
};

afterEach(async () => {
    cleanup();

    await act(async () => {
        await i18n.changeLanguage("en");
    });
});

describe("BottomTabBar", () => {
    it("renders all mobile navigation labels in Hindi for authenticated users", async () => {
        await act(async () => {
            await i18n.changeLanguage("hi");
        });

        renderBottomTabBar();

        expect(screen.getByText("होम")).toBeInTheDocument();
        expect(screen.getByText("लेख")).toBeInTheDocument();
        expect(screen.getByText("चैट")).toBeInTheDocument();
        expect(screen.getByText("सदस्यताएँ")).toBeInTheDocument();
        expect(screen.getByText("आप")).toBeInTheDocument();
    });
    it("invalidates the latest and following feeds after posting from mobile", async () => {
        const user = userEvent.setup();

        server.use(
            http.post(`${API}/my-publications`, () =>
                HttpResponse.json({ publications: [] }),
            ),
            http.post(`${API}/create-text-post`, () =>
                HttpResponse.json({ success: true }),
            ),
        );

        const { queryClient } = renderBottomTabBar();
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

        await act(async () => {
            await user.click(screen.getByRole("button", { name: "Create" }));
        });

        await act(async () => {
            await user.click(screen.getByText("Post"));
        });

        await act(async () => {
            await user.type(
                screen.getByPlaceholderText("Write to the world..."),
                "Testing feed updates",
            );
        });

        await act(async () => {
            await user.click(screen.getByRole("button", { name: "Post" }));
        });

        await waitFor(() => {
            expect(invalidateSpy).toHaveBeenCalledWith({
                queryKey: queryKeys.blogs.latest(),
            });
            expect(invalidateSpy).toHaveBeenCalledWith({
                queryKey: queryKeys.blogs.following(),
            });
            expect(invalidateSpy).toHaveBeenCalledWith({
                queryKey: queryKeys.blogs.userWrittenAll(),
            });
            expect(invalidateSpy).toHaveBeenCalledWith({
                queryKey: queryKeys.publications.feeds(),
            });
        });
    });
});
