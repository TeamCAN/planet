import { useEffect, useRef } from "react";


// Returns a ref that gets set to true when the tab regains visibility, so callers
// can skip the next frame (e.g. to avoid a large delta after being backgrounded)
export function useSkipUnfocusedFrame() {
  const skipNextFrameRef = useRef(false);

  useEffect(() => {
    const handler = () => {
      if (document.visibilityState === "visible") {
        skipNextFrameRef.current = true;
      }
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);

  return skipNextFrameRef;
}