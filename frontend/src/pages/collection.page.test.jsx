import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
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

const renderCollection = (articles) => {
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

    renderCollection([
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
    ]);

    expect(screen.getAllByTestId("text-post-card")).toHaveLength(1);
    expect(screen.getByTestId("text-post-card")).toHaveTextContent("A short thought");
    expect(screen.getAllByTestId("blog-post-card")).toHaveLength(1);
    expect(screen.getByTestId("blog-post-card")).toHaveTextContent("Long form article");
  });
});
