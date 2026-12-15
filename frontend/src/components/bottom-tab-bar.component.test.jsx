import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { UserContext } from "../App";
import { API } from "../test/msw/handlers";
import { server } from "../test/msw/server";
import i18n from "../i18n";
import BottomTabBar from "./bottom-tab-bar.component";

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

    return render(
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
});
