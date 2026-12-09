import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import BlogPage from "./blog.page.jsx";

const { useBlogDetail } = vi.hoisted(() => ({
  useBlogDetail: vi.fn(),
}));

vi.mock("../hooks/queries", () => ({
  useBlogDetail: (...args) => useBlogDetail(...args),
  useBlogActivity: () => ({ data: null }),
  useSimilarBlogs: () => ({ data: [] }),
  usePollVoteStatus: () => ({ data: null }),
}));

vi.mock("../hooks/mutations", () => ({
  useVotePoll: () => ({ mutate: vi.fn() }),
}));

vi.mock("../hooks/useReadTracker", () => ({
  default: () => {},
}));

vi.mock("../App", async () => {
  const { createContext } = await import("react");
  return {
    UserContext: createContext({
      userAuth: { username: "viewer", access_token: "" },
      setUserAuth: () => {},
    }),
  };
});

vi.mock("../components/comments.component", () => ({
  default: () => null,
  fetchComments: () => Promise.resolve({ results: [] }),
}));

vi.mock("../components/blog-interaction.component", () => ({
  default: () => null,
}));

vi.mock("../components/blog-content.component", () => ({
  default: () => null,
}));

vi.mock("../components/reading-progress.component", () => ({
  default: () => null,
}));

vi.mock("../components/follow-button.component", () => ({
  default: () => <button type="button">Follow</button>,
}));

vi.mock("../components/subscribe-button.component", () => ({
  default: () => <button type="button">Subscribe</button>,
}));

vi.mock("../components/right-sidebar.component", () => ({
  default: () => null,
}));

vi.mock("../components/keep-reading.component", () => ({
  saveReadingProgress: () => {},
}));

const makeArticle = (overrides = {}) => ({
  _id: "blog1",
  blog_id: "welcome-to-kalamio",
  type: "blog",
  title: "Welcome to Kalamio: A Tour for Contributors",
  des: "A short tour.",
  tags: [],
  content: [],
  banner: "",
  draft: false,
  readTime: 3,
  publishedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  author: {
    _id: "author1",
    personal_info: {
      fullname: "Jordan Lee",
      username: "demo",
      profile_img: "",
      bio: "",
    },
    account_info: { total_posts: 1, total_reads: 10 },
  },
  publication: {
    _id: "pub1",
    title: "Kalamio Dev Notes",
    slug: "kalamio-dev-notes",
    description: "Notes",
    profile_photo: "",
    total_subscribers: 5,
    total_posts: 1,
  },
  activity: { total_likes: 0, total_comments: 0, total_reads: 10, total_parent_comments: 0 },
  ...overrides,
});

const renderArticle = (article) => {
  useBlogDetail.mockReturnValue({
    data: article,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
  return render(
    <MemoryRouter initialEntries={["/blog/welcome-to-kalamio"]}>
      <Routes>
        <Route path="/blog/:blog_id" element={<BlogPage />} />
      </Routes>
    </MemoryRouter>,
  );
};

describe("BlogPage article author line", () => {
  beforeEach(() => {
    useBlogDetail.mockReset();
  });

  it("renders 'Published in {name}' with a link to the publication", async () => {
    renderArticle(makeArticle());
    await waitFor(() => expect(screen.getByText("3 min read")).toBeInTheDocument());

    const pubLinks = screen.getAllByRole("link", { name: "Kalamio Dev Notes" });
    const pubLine = pubLinks[0].closest("p");

    expect(pubLine).not.toBeNull();
    expect(pubLine).toHaveTextContent("Published in Kalamio Dev Notes");
    expect(pubLinks[0]).toHaveAttribute("href", "/publication/kalamio-dev-notes");
  });
});

describe("BlogPage semantic markup", () => {
  beforeEach(() => {
    useBlogDetail.mockReset();
  });

  it("wraps the article view in an <article> that holds the title, byline and body", async () => {
    renderArticle(makeArticle());
    await waitFor(() => expect(screen.getByText("3 min read")).toBeInTheDocument());

    const article = screen.getByRole("article");
    expect(article).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(article).toContainElement(screen.getByRole("link", { name: "@demo" }));
  });

  it("renders the published date as a <time> with the machine date and the full date as a title", async () => {
    const publishedAt = "2026-11-02T10:30:00.000Z";
    renderArticle(makeArticle({ publishedAt }));
    await waitFor(() => expect(screen.getByText("3 min read")).toBeInTheDocument());

    const time = document.querySelector("time");
    expect(time).not.toBeNull();
    expect(time).toHaveAttribute("datetime", publishedAt);
    expect(time).toHaveAttribute("title", "2 Nov 2026");
    expect(time).toHaveTextContent("2 Nov");
  });

  it("keeps the relative text for recent posts and still gives the full date as a title", async () => {
    renderArticle(makeArticle());
    await waitFor(() => expect(screen.getByText("3 min read")).toBeInTheDocument());

    const time = document.querySelector("time");
    expect(time).toHaveTextContent("2d ago");
    expect(time.getAttribute("title")).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
  });

  it("shows 'Draft' instead of a <time> for drafts", async () => {
    renderArticle(makeArticle({ draft: true }));
    await waitFor(() => expect(screen.getByText("3 min read")).toBeInTheDocument());

    expect(document.querySelector("time")).toBeNull();
    expect(screen.getByText("Draft")).toBeInTheDocument();
  });

  it("renders tags as links to the tag's search page, encoding special characters", async () => {
    renderArticle(makeArticle({ tags: ["react", "c++ tips"] }));
    await waitFor(() => expect(screen.getByText("3 min read")).toBeInTheDocument());

    expect(screen.getByRole("link", { name: "#react" })).toHaveAttribute("href", "/search/react");
    expect(screen.getByRole("link", { name: "#c++ tips" })).toHaveAttribute("href", "/search/c%2B%2B%20tips");
  });

  it("uses <article> and <time> for text posts too", async () => {
    renderArticle(
      makeArticle({ type: "text_post", text_content: "hello there", publication: null }),
    );
    await waitFor(() => expect(screen.getByText("hello there")).toBeInTheDocument());

    const article = screen.getByRole("article");
    expect(article).toContainElement(screen.getByText("hello there"));
    expect(article.querySelector("time")).not.toBeNull();
  });
});
