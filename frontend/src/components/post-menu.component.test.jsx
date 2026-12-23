import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import toast from "react-hot-toast";
import { UserContext } from "../App";
import { API } from "../test/msw/handlers";
import { server } from "../test/msw/server";
import { queryKeys } from "../common/queryKeys";
import api from "../common/api";
import PostMenu from "./post-menu.component";

vi.mock("../hooks/queries", async (importOriginal) => ({
    ...(await importOriginal()),
    useArticleCollections: () => ({ data: [] }),
    useFollowStatus: () => ({ data: false }),
}));

const renderPostMenu = () => {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
        },
    });

    render(
        <QueryClientProvider client={queryClient}>
            <UserContext.Provider
                value={{
                    userAuth: {
                        username: "demo",
                        access_token: "test-token",
                    },
                    setUserAuth: () => {},
                }}
            >
                <MemoryRouter>
                    <PostMenu
                        blogId="test-post"
                        authorId="test-author"
                        authorUsername="demo"
                        postType="text_post"
                    />
                </MemoryRouter>
            </UserContext.Provider>
        </QueryClientProvider>,
    );

    return queryClient;
};

const clickDelete = async (user) => {
    await act(async () => {
        await user.click(screen.getByRole("button", { name: "Post options" }));
    });

    await act(async () => {
        await user.click(screen.getByText("Delete"));
    });
};

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe("PostMenu", () => {
    it("invalidates blog queries and shows a success toast after deletion", async () => {
        const user = userEvent.setup();

        server.use(
            http.post(`${API}/delete-blog`, () =>
                HttpResponse.json({ success: true }),
            ),
        );

        vi.spyOn(window, "confirm").mockReturnValue(true);
        const successSpy = vi.spyOn(toast, "success").mockReturnValue("test");

        const queryClient = renderPostMenu();
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

        await clickDelete(user);

        await waitFor(() => {
            expect(invalidateSpy).toHaveBeenCalledWith({
                queryKey: queryKeys.blogs.all(),
            });
            expect(successSpy).toHaveBeenCalledWith("Post deleted");
        });
    });

    it("does not invalidate blog queries when deletion fails", async () => {
        const user = userEvent.setup();

        server.use(
            http.post(`${API}/delete-blog`, () =>
                HttpResponse.json(
                    { error: "Failed to delete" },
                    { status: 400 },
                ),
            ),
        );

        vi.spyOn(window, "confirm").mockReturnValue(true);
        const errorSpy = vi.spyOn(toast, "error").mockReturnValue("test");

        const queryClient = renderPostMenu();
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

        await clickDelete(user);

        await waitFor(() => {
            expect(errorSpy).toHaveBeenCalledWith("Failed to delete");
        });

        expect(invalidateSpy).not.toHaveBeenCalled();
    });

    it("does not send a deletion request when cancelled", async () => {
        const user = userEvent.setup();

        vi.spyOn(window, "confirm").mockReturnValue(false);
        const postSpy = vi.spyOn(api, "post");

        const queryClient = renderPostMenu();
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

        await clickDelete(user);

        expect(postSpy).not.toHaveBeenCalledWith(
            "/delete-blog",
            expect.anything(),
        );
        expect(invalidateSpy).not.toHaveBeenCalled();
    });
});