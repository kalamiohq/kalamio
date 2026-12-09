import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import TiptapRenderer from "./tiptap-renderer";

const doc = (...content) => ({ type: "doc", content });
const linkParagraph = (text, href) => ({
    type: "paragraph",
    content: [{ type: "text", text, marks: [{ type: "link", attrs: { href } }] }],
});

describe("TiptapRenderer links", () => {
    it("links web, mailto: and tel: URLs", () => {
        render(<TiptapRenderer content={doc(
            linkParagraph("site", "https://example.com/a?b=1"),
            linkParagraph("mail", "mailto:ada@example.com"),
            linkParagraph("call", "tel:+15551234567"),
        )} />);

        expect(screen.getByText("site").closest("a")).toHaveAttribute("href", "https://example.com/a?b=1");
        expect(screen.getByText("mail").closest("a")).toHaveAttribute("href", "mailto:ada@example.com");
        expect(screen.getByText("call").closest("a")).toHaveAttribute("href", "tel:+15551234567");
    });

    it("keeps the text but drops the href for other schemes, saved before the server checked them", () => {
        render(<TiptapRenderer content={doc(
            linkParagraph("one", "java\tscript:alert(1)"),
            linkParagraph("two", "data:text/html,<p>hi</p>"),
        )} />);

        expect(screen.getByText("one").closest("a")).not.toHaveAttribute("href");
        expect(screen.getByText("two").closest("a")).not.toHaveAttribute("href");
    });

    it("drops the href of a file attachment that isn't a web link", () => {
        render(<TiptapRenderer content={doc(
            { type: "fileAttachment", attrs: { url: "javascript:alert(1)", filename: "notes.pdf" } },
            { type: "fileAttachment", attrs: { url: "https://cdn.example.com/report.pdf", filename: "report.pdf" } },
        )} />);

        expect(screen.getByText("notes.pdf").closest("a")).not.toHaveAttribute("href");
        expect(screen.getByText("report.pdf").closest("a")).toHaveAttribute("href", "https://cdn.example.com/report.pdf");
    });
});
