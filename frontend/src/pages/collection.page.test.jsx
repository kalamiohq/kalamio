import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CollectionPage from "./collection.page.jsx";

const { useCollectionDetail } = vi.hoisted(() => ({
  useCollectionDetail: vi.fn(),
}));

vi.mock("../hooks/queries", () => ({
  useCollectionDetail: (...args) => useCollectionDetail(...args),
}));

vi.mock("../components/blog-post.component", () => ({
  default: ({ content }) => <div data-testid="blog-post-card">{content.title}</div>,
}));

vi.mock("../components/text-post-card.component", () => ({
  default: ({ content }) => <div data-testid="text-post-card">{content.text_content}</div>,
}));

vi.mock("../App", async () => {
  const { createContext } = await import("react");
  return {
    UserContext: createContext({
      userAuth: { username: "ada", access_token: "token" },
    }),
  };
});

const renderCollection = ({ collection = {}, articles = [] } = {}) => {
  useCollectionDetail.mockReturnValue({
    isLoading: false,
    data: {
      collection: {
        _id: "col-1",
        title: "Saved",
        description: "",
        visibility: "private",
        is_default: false,
        is_owner: true,
        total_articles: articles.length,
        owner: { personal_info: { fullname: "Ada Lovelace", username: "ada", profile_img: "" } },
        ...collection,
      },
      articles,
      totalDocs: articles.length,
    },
  });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/collection/col-1"]}>
        <Routes>
          <Route path="/collection/:collectionId" element={<CollectionPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("CollectionPage", () => {
  beforeEach(() => {
    useCollectionDetail.mockReset();
  });

  it("renders TextPostCard for short posts and BlogPostCard for articles", () => {
    const author = { personal_info: { fullname: "Ada Lovelace", username: "ada", profile_img: "" } };

    renderCollection({
      articles: [
        {
          blog: {
            _id: "post-1",
            blog_id: "tp-123",
            type: "text_post",
            text_content: "A short thought",
            images: ["https://cdn.example.com/pic.jpg"],
            author,
          },
        },
        {
          blog: {
            _id: "post-2",
            blog_id: "my-article",
            type: "blog",
            title: "Long form article",
            readTime: 5,
            author,
          },
        },
      ],
    });

    expect(screen.getAllByTestId("text-post-card")).toHaveLength(1);
    expect(screen.getByTestId("text-post-card")).toHaveTextContent("A short thought");
    expect(screen.getAllByTestId("blog-post-card")).toHaveLength(1);
    expect(screen.getByTestId("blog-post-card")).toHaveTextContent("Long form article");
  });
});

describe("collection editing", () => {
  beforeEach(() => {
    useCollectionDetail.mockReset();
  });

  it("restores saved values when reopening after canceling", async () => {
    const user = userEvent.setup();
    renderCollection({
      collection: {
        title: "Reading list",
        description: "Saved articles",
        visibility: "public",
        is_owner: true,
        owner: { personal_info: { username: "reader", fullname: "Reader" } },
        total_articles: 0,
      },
      articles: [],
    });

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
