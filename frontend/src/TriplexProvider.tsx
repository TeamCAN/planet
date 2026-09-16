import React from "react";
import { TriplexContext } from "./TriplexContext";

export default function TriplexProvider({ children, isTriplex = true }: { children: React.ReactNode; isTriplex?: boolean }) {
  return (
    <TriplexContext.Provider value={{ isTriplex }}>
      {children}
    </TriplexContext.Provider>
  );
}