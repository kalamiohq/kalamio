import { useCallback, useEffect, useState } from "react";

// True once the element given to `ref` has scrolled out of view.
export const useScrolledPast = () => {
  const [node, setNode] = useState(null);
  const [scrolledPast, setScrolledPast] = useState(false);
  const ref = useCallback((element) => setNode(element), []);

  useEffect(() => {
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(([entry]) =>
      setScrolledPast(!entry.isIntersecting)
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return [ref, scrolledPast];
};
