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

  it("renders 'Published in {name}' as inline text rather than a squeezed flex row", async () => {
    renderArticle(makeArticle());
    await waitFor(() => expect(screen.getByText("3 min read")).toBeInTheDocument());

    const pubLinks = screen.getAllByRole("link", { name: "Kalamio Dev Notes" });
    const pubLine = pubLinks[0].closest("p");

    expect(pubLine).not.toBeNull();
    expect(pubLine).toHaveTextContent("Published in Kalamio Dev Notes");
    expect(pubLine.className).not.toContain("flex");
  });

  it("stacks date and read time under the author info on small screens and pins right on sm+", async () => {
    renderArticle(makeArticle());
    await waitFor(() => expect(screen.getByText("3 min read")).toBeInTheDocument());

    const readTimeEl = screen.getByText("3 min read");
    const metaContainer = readTimeEl.parentElement;

    expect(metaContainer.className).toContain("flex-wrap");
    expect(metaContainer.className).toContain("sm:ml-auto");
    expect(metaContainer.className).toContain("sm:self-start");
    expect(metaContainer.className).toContain("sm:flex-col");
    expect(metaContainer.className).toContain("sm:items-end");

    const dot = metaContainer.querySelector('[aria-hidden="true"]');
    expect(dot).not.toBeNull();
    expect(dot).toHaveTextContent("·");
    expect(dot.className).toContain("sm:hidden");

    const authorAndMetaWrapper = metaContainer.parentElement;
    expect(authorAndMetaWrapper.className).toContain("flex-col");
    expect(authorAndMetaWrapper.className).toContain("sm:flex-row");
  });
});
