"use client";

import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

export type WorkspaceLanguage = "EN" | "SI";

interface LanguageContextValue {
  language: WorkspaceLanguage;
  setLanguage: (lang: WorkspaceLanguage) => void;
  toggleLanguage: () => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "EN",
  setLanguage: () => {},
  toggleLanguage: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<WorkspaceLanguage>("EN");

  function toggleLanguage() {
    setLanguage((prev) => (prev === "EN" ? "SI" : "EN"));
  }

  return (
    <LanguageContext.Provider
      value={{ language, setLanguage, toggleLanguage }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useWorkspaceLanguage() {
  return useContext(LanguageContext);
}
