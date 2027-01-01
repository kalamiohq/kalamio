import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { createContext } from "react";
import ProfilePage from "./profile.page.jsx";

const { useUserProfile, useUserBlogs, blockMutate } = vi.hoisted(() => ({
  useUserProfile: vi.fn(),
  useUserBlogs: vi.fn(),
  blockMutate: vi.fn(),
}));

vi.mock("../hooks/queries", () => ({
  useUserProfile: (...args) => useUserProfile(...args),
  useUserBlogs: (...args) => useUserBlogs(...args),
  useUserPublications: () => ({ data: [] }),
  useUserCollections: () => ({ data: [] }),
  useFollowsBack: () => ({ data: false }),
  useBlockStatus: () => ({ data: { is_blocked: false } }),
}));

vi.mock("../hooks/mutations", () => ({
  useBlockAction: () => ({ mutate: blockMutate }),
}));

// Shown only on someone else's profile; they have their own data hooks and tests.
vi.mock("../components/follow-button.component", () => ({ default: () => null }));
vi.mock("../components/subscribe-button.component", () => ({ default: () => null }));

vi.mock("../App", async () => {
  const { createContext } = await import("react");
  return {
    UserContext: createContext({
      userAuth: { username: "viewer", access_token: "" },
      setUserAuth: () => {},
    }),
  };
});

const publicProfile = {
  personal_info: {
    fullname: "Ada Lovelace",
    username: "ada",
    profile_img: "",
    bio: "Writer",
  },
  account_info: { total_posts: 1, total_reads: 2, total_followers: 3, total_following: 4 },
  account_status: { status: "active" },
  privacy_settings: { show_profile: "everyone" },
  social_links: {},
  joinedAt: "2026-01-01",
};

const privateProfile = {
  ...publicProfile,
  privacy_settings: { show_profile: "logged_in" },
};

const deactivatedProfile = {
  ...publicProfile,
  account_status: { status: "deactivated" },
};

const renderProfile = (profile) => {
  useUserProfile.mockReturnValue({ data: profile, isLoading: false, isError: false, error: null, refetch: vi.fn() });
  useUserBlogs.mockReturnValue({ data: { blogs: [] }, isLoading: false, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false });
  return render(
    <MemoryRouter initialEntries={["/user/ada"]}>
      <ProfilePage />
    </MemoryRouter>,
  );
};

const rssLink = () =>
  document.head.querySelector('link[rel="alternate"][type="application/rss+xml"]');

describe("profile page RSS feed", () => {
  beforeEach(() => {
    useUserProfile.mockReset();
    useUserBlogs.mockReset();
    rssLink()?.remove();
  });

  it("advertises the feed in <head> for a public active profile, without a visible button", async () => {
    renderProfile(publicProfile);
    await waitFor(() =>
      expect(rssLink()).toHaveAttribute("href", expect.stringContaining("/api/v1/feed/user/ada.xml")),
    );
    expect(screen.queryByText("RSS")).not.toBeInTheDocument();
  });

  it("does not advertise a feed for a logged-in-only profile", async () => {
    renderProfile(privateProfile);
    await waitFor(() => expect(screen.getByText("@ada")).toBeInTheDocument());
    expect(rssLink()).toBeNull();
  });

  it("does not advertise a feed for a deactivated profile", async () => {
    renderProfile(deactivatedProfile);
    await waitFor(() => expect(screen.getByText("@ada")).toBeInTheDocument());
    expect(rssLink()).toBeNull();
  });
});

describe("profile statistics labels", () => {
  beforeEach(() => {
    useUserProfile.mockReset();
    useUserBlogs.mockReset();
  });
  it.each([
    [0, "Articles", "Reads", "Followers"],
    [1, "Article", "Read", "Follower"],
    [2, "Articles", "Reads", "Followers"],
  ])("uses correct labels for a count of %i", async (count, articles, reads, followers) => {
    const profile = {
      ...publicProfile,
      account_info: {
        ...publicProfile.account_info,
        total_posts: count,
        total_reads: count,
        total_followers: count,
      },
    };
    renderProfile(profile);

    await waitFor(() => {
      expect(screen.getByText("@ada")).toBeInTheDocument();
    });
    expect(screen.getByText(articles)).toBeInTheDocument();
    expect(screen.getByText(reads)).toBeInTheDocument();
    expect(screen.getByText(followers)).toBeInTheDocument();
    expect(screen.getByText("Following")).toBeInTheDocument();
  });
});

describe("block confirmation", () => {
  let confirmSpy;

  beforeEach(() => {
    useUserProfile.mockReset();
    useUserBlogs.mockReset();
    blockMutate.mockReset();
    confirmSpy = vi.spyOn(window, "confirm");
  });

  afterEach(() => confirmSpy.mockRestore());

  const blockDialog = () => screen.getByText("Block @ada?").closest(".confirm-modal");

  // Visit someone else's profile, so the Block button is shown instead of Edit Profile.
  const renderOtherProfile = () => {
    useUserProfile.mockReturnValue({ data: { ...publicProfile, _id: "user-ada" }, isLoading: false, isError: false, error: null, refetch: vi.fn() });
    useUserBlogs.mockReturnValue({ data: { blogs: [] }, isLoading: false, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false });
    return render(
      <MemoryRouter initialEntries={["/user/ada"]}>
        <Routes>
          <Route path="/user/:id" element={<ProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );
  };

  it("asks with Kalamio's danger dialog and does nothing when canceled", async () => {
    renderOtherProfile();

    fireEvent.click(await screen.findByTitle("Block user"));
    expect(within(blockDialog()).getByText("They won't be able to follow you or send messages.")).toBeInTheDocument();
    expect(within(blockDialog()).getByRole("button", { name: "Block" })).toHaveClass("confirm-modal__btn--danger");

    fireEvent.click(within(blockDialog()).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Block @ada?")).not.toBeInTheDocument();
    expect(blockMutate).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("blocks the user after confirming", async () => {
    renderOtherProfile();

    fireEvent.click(await screen.findByTitle("Block user"));
    fireEvent.click(within(blockDialog()).getByRole("button", { name: "Block" }));

    expect(screen.queryByText("Block @ada?")).not.toBeInTheDocument();
    expect(blockMutate).toHaveBeenCalledWith({ userId: "user-ada", action: "block" });
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
