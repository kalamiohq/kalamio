import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ArticlePreview from "./ArticlePreview";

vi.mock("../blog-content.component", () => ({ default: () => null }));

const draft = (words) => ({
    type: "doc",
    content: [{
        type: "paragraph",
        content: [{ type: "text", text: Array(words).fill("word").join(" ") }],
    }],
});

describe("ArticlePreview reading time", () => {
    it("shows one minute for the 320-word draft", () => {
        render(<ArticlePreview blog={{ title: "Reading time test", content: draft(320) }} />);
        expect(screen.getByText(/Draft preview · 1 min read/)).toBeInTheDocument();
    });

    it("counts both title and description at the rounding boundary", () => {
        const blog = { content: [draft(352)], title: "Reading time test" };
        const { rerender } = render(<ArticlePreview blog={blog} />);
        expect(screen.getByText(/Draft preview · 1 min read/)).toBeInTheDocument();

        rerender(<ArticlePreview blog={{ ...blog, des: "Draft description" }} />);
        expect(screen.getByText(/Draft preview · 2 min read/)).toBeInTheDocument();
    });
});
