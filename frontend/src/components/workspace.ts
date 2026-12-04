import { createContext, useContext } from "react";
import type { Selection } from "../api/client";
export const WorkspaceContext = createContext<Selection | null>(null);
export function useSelection() {
  const selection = useContext(WorkspaceContext);
  if (!selection) throw new Error("분석 모델을 선택해야 합니다.");
  return selection;
}
