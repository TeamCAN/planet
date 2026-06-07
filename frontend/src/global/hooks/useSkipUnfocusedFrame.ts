import { useEffect, useRef } from "react";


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