import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useScrolledPast } from "./useScrolledPast";

afterEach(() => vi.unstubAllGlobals());

const Probe = () => {
  const [ref, scrolled] = useScrolledPast();
  return (
    <>
      <div ref={ref} />
      <p>{scrolled ? "scrolled" : "top"}</p>
    </>
  );
};

test("follows whether the marker is in view", () => {
  let notify;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback) { notify = callback; }
    observe() {}
    disconnect() {}
  });

  render(<Probe />);
  expect(screen.getByText("top")).toBeTruthy();

  act(() => notify([{ isIntersecting: false }]));
  expect(screen.getByText("scrolled")).toBeTruthy();

  act(() => notify([{ isIntersecting: true }]));
  expect(screen.getByText("top")).toBeTruthy();
});
