import React from "react";

export const TriplexContext = React.createContext({ isTriplex: false });
export default function TriplexProvider({ children, isTriplex = true }: { children: React.ReactNode; isTriplex?: boolean }) {
  return (
    <TriplexContext.Provider value={{ isTriplex }}>
      {children}
    </TriplexContext.Provider>
  );
}