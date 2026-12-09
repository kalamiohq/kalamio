import { describe, it, expect } from "vitest";
import { safeHref } from "./safe-url";

describe("safeHref", () => {
    it.each([
        "https://example.com/post?a=1&b=2",
        "http://example.com",
        "/user/ada",
        "#notes",
        "example.com/page",
    ])("returns the web link %s unchanged", (url) => {
        expect(safeHref(url)).toBe(url);
    });

    it.each([
        "javascript:alert(1)",
        "JavaScript:alert(1)",
        "java\tscript:alert(1)",
        "java\nscript:alert(1)",
        "\u0001javascript:alert(1)",
        "data:text/html,<p>hi</p>",
        "vbscript:msgbox(1)",
        "file:///etc/passwd",
    ])("returns undefined for %j", (url) => {
        expect(safeHref(url)).toBeUndefined();
        expect(safeHref(url, { allowContact: true })).toBeUndefined();
    });

    it("allows mailto: and tel: only when asked", () => {
        expect(safeHref("mailto:ada@example.com")).toBeUndefined();
        expect(safeHref("mailto:ada@example.com", { allowContact: true })).toBe("mailto:ada@example.com");
        expect(safeHref("tel:+15551234567", { allowContact: true })).toBe("tel:+15551234567");
    });

    it("returns undefined for empty and non-string values", () => {
        expect(safeHref("")).toBeUndefined();
        expect(safeHref("   ")).toBeUndefined();
        expect(safeHref(undefined)).toBeUndefined();
        expect(safeHref(null)).toBeUndefined();
        expect(safeHref(42)).toBeUndefined();
    });
});
