import type { ReactNode } from "react";
export function Notice({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "warning" | "error";
}) {
  return (
    <div
      className={`notice ${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
export function QueryState({
  pending,
  error,
  retry,
}: {
  pending: boolean;
  error: Error | null;
  retry?: () => void;
}) {
  if (error)
    return (
      <Notice tone="error">
        {error.message}{" "}
        {retry && (
          <button className="text-button" onClick={retry}>
            다시 시도
          </button>
        )}
      </Notice>
    );
  if (pending)
    return (
      <div className="loading" role="status">
        데이터를 불러오고 있습니다.
      </div>
    );
  return null;
}
const validationLabel = {
  pass: "검토 통과",
  fail: "검토 실패 · 추가 검토 필요",
  insufficient: "근거 부족",
  no_numbers: "검증 대상 수치 없음",
  unavailable: "검증 결과 없음",
};
export function ValidationBadge({
  status,
}: {
  status: keyof typeof validationLabel;
}) {
  return (
    <span
      className={`badge ${status === "pass" ? "positive" : status === "fail" ? "negative" : status === "insufficient" ? "warning" : ""}`}
    >
      {validationLabel[status]}
    </span>
  );
}
