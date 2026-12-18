import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockI18n = vi.hoisted(() => ({
    resolvedLanguage: "en",
    language: "en",
    changeLanguage: vi.fn(),
    reloadResources: vi.fn(),
    hasResourceBundle: vi.fn(),
}));

vi.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key) => key,
        i18n: mockI18n,
    }),
}));

vi.mock("../common/usePageTitle", () => ({
    default: vi.fn(),
}));

vi.mock("../common/page-animation", () => ({
    default: ({ children }) => children,
}));

import LanguageSettingsPage from "./language-settings.page";

const renderPage = () => render(<LanguageSettingsPage />);

beforeEach(() => {
    mockI18n.resolvedLanguage = "en";
    mockI18n.language = "en";

    mockI18n.changeLanguage.mockReset();
    mockI18n.reloadResources.mockReset();
    mockI18n.hasResourceBundle.mockReset();

    mockI18n.changeLanguage.mockImplementation(async (language) => {
        mockI18n.language = language;
        mockI18n.resolvedLanguage = language;
    });

    mockI18n.reloadResources.mockImplementation(
        (languages, namespaces, callback) => {
            callback?.(null);
            return Promise.resolve();
        },
    );

    mockI18n.hasResourceBundle.mockReturnValue(true);
});

afterEach(cleanup);

describe("Language Settings Page", () => {
    it("keeps the error visible when retrying Hindi also fails", async () => {
        const user = userEvent.setup();

        mockI18n.changeLanguage.mockImplementation(async () => {
            mockI18n.resolvedLanguage = "en";
        });

        mockI18n.reloadResources.mockImplementation(
            (languages, namespaces, callback) => {
                callback?.(new Error("Hindi loading failed"));
                return Promise.resolve();
            },
        );

        renderPage();

        await act(async () => {
            await user.selectOptions(
                screen.getByRole("combobox", {
                    name: "settings.language.label",
                }),
                "hi",
            );
        });

        expect(await screen.findByRole("alert")).toBeInTheDocument();

        await act(async () => {
            await user.click(
                screen.getByRole("button", { name: "Retry Hindi" }),
            );
        });

        expect(screen.getByRole("alert")).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Retry Hindi" }),
        ).toBeEnabled();
    });

    it("renders the available languages", () => {
        renderPage();

        expect(
            screen.getByRole("option", { name: "English" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("option", { name: "हिन्दी" }),
        ).toBeInTheDocument();
    });

    it("switches to Hindi successfully", async () => {
        const user = userEvent.setup();

        renderPage();

        await act(async () => {
            await user.selectOptions(
                screen.getByRole("combobox", {
                    name: "settings.language.label",
                }),
                "hi",
            );
        });

        await waitFor(() => {
            expect(mockI18n.changeLanguage).toHaveBeenCalledWith("hi");
            expect(mockI18n.resolvedLanguage).toBe("hi");
        });

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("shows an error and retry button when Hindi loading fails", async () => {
        const user = userEvent.setup();

        mockI18n.changeLanguage.mockImplementation(async (language) => {
            mockI18n.language = language;
            mockI18n.resolvedLanguage = "en";
        });

        renderPage();

        await act(async () => {
            await user.selectOptions(
                screen.getByRole("combobox", {
                    name: "settings.language.label",
                }),
                "hi",
            );
        });

        expect(await screen.findByRole("alert")).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Retry Hindi" }),
        ).toBeInTheDocument();
    });

    it("retries Hindi loading successfully", async () => {
        const user = userEvent.setup();

        mockI18n.changeLanguage
            .mockImplementationOnce(async (language) => {
                mockI18n.language = language;
                mockI18n.resolvedLanguage = "en";
            })
            .mockImplementation(async (language) => {
                mockI18n.language = language;
                mockI18n.resolvedLanguage = language;
            });

        renderPage();

        await act(async () => {
            await user.selectOptions(
                screen.getByRole("combobox", {
                    name: "settings.language.label",
                }),
                "hi",
            );
        });

        expect(await screen.findByRole("alert")).toBeInTheDocument();

        await act(async () => {
            await user.click(
                screen.getByRole("button", { name: "Retry Hindi" }),
            );
        });

        await waitFor(() => {
            expect(mockI18n.reloadResources).toHaveBeenCalledWith(
                ["hi"],
                ["translation"],
                expect.any(Function),
            );
            expect(mockI18n.resolvedLanguage).toBe("hi");
            expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        });
    });
});
