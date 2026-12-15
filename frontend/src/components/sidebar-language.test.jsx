import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ThemeContext, UserContext } from "../App";
import i18n from "../i18n";
import LanguageSettingsPage from "../pages/language-settings.page";
import LeftSidebar from "./left-sidebar.component";

const renderLanguageSettings = () => {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });

    return render(
        <QueryClientProvider client={queryClient}>
            <UserContext.Provider
                value={{
                    userAuth: { access_token: "test-token" },
                    setUserAuth: () => {},
                }}
            >
                <ThemeContext.Provider
                    value={{ theme: "dark", setTheme: () => {} }}
                >
                    <MemoryRouter
                        initialEntries={["/settings/language"]}
                        future={{
                            v7_startTransition: true,
                            v7_relativeSplatPath: true,
                        }}
                    >
                        <LeftSidebar />
                        <LanguageSettingsPage />
                    </MemoryRouter>
                </ThemeContext.Provider>
            </UserContext.Provider>
        </QueryClientProvider>,
    );
};

describe("Sidebar language switching", () => {
    beforeEach(async () => {
        localStorage.removeItem("kalamio-language");

        await act(async () => {
            await i18n.changeLanguage("en");
        });
    });

    afterEach(() => {
        cleanup();
    });

    it("renders translated settings links for authenticated users", () => {
        renderLanguageSettings();

        expect(
            screen.getByRole("link", { name: "Edit Profile" }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole("link", { name: "Change Password" }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole("link", { name: "Notifications" }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole("link", { name: "Privacy" }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole("link", { name: "Account" }),
        ).toBeInTheDocument();
    });

    it("updates sidebar labels to Hindi and saves the selected language", async () => {
        const user = userEvent.setup();

        renderLanguageSettings();

        expect(
            screen.getByRole("link", { name: "Edit Profile" }),
        ).toBeInTheDocument();

        await act(async () => {
            await user.selectOptions(
                screen.getByRole("combobox", { name: "Select Language" }),
                "hi",
            );
        });

        expect(
            await screen.findByRole("link", { name: "प्रोफ़ाइल संपादित करें" }),
        ).toBeInTheDocument();

        expect(localStorage.getItem("kalamio-language")).toBe("hi");
        expect(i18n.resolvedLanguage).toBe("hi");
    });
});
