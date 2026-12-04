import type { Evidence as EvidenceItem } from "../api/contracts";
import { displayEastern } from "../utils/dates";
import ReactMarkdown from "react-markdown";
import { safeSource } from "../utils/source";
export function EvidencePanel({
  items,
  prefix,
}: {
  items: EvidenceItem[];
  prefix: string;
}) {
  const groups = new Map<string, { item: EvidenceItem; index: number }[]>();
  items.forEach((item, index) => {
    const group = groups.get(item.doc_id) ?? [];
    group.push({ item, index });
    groups.set(item.doc_id, group);
  });
  return (
    <section className="evidence-section">
      <div className="section-heading">
        <h3>공시 근거</h3>
        <span>
          {items.filter((e) => e.cited).length}개 인용 / {items.length}개 검색
        </span>
      </div>
      <p className="muted small">
        유사도는 검색 순위를 위한 점수입니다. 답변의 정확도나 확률을 뜻하지
        않습니다.
      </p>
      {!items.length && (
        <div className="empty">표시할 공시 조각이 없습니다.</div>
      )}
      {Array.from(groups.entries()).map(([docId, entries]) => (
        <section
          className="evidence-document"
          key={docId}
          aria-label={`공시 ${entries[0].item.title ?? docId}`}
        >
          <h4>{entries[0].item.title ?? docId}</h4>
          <p className="muted small">
            접수 {displayEastern(entries[0].item.accepted_at)} ·{" "}
            {entries.length}개 발췌
          </p>
          {entries.map(({ item, index }) => (
            <article
              className={`evidence-item ${item.cited ? "is-cited" : ""}`}
              key={item.chunk_id}
              id={`${prefix}-evidence-${index + 1}`}
              tabIndex={-1}
            >
              <div className="evidence-heading">
                <span className="citation-number">[{index + 1}]</span>
                <strong>{item.document_key}</strong>
                <span className={`badge ${item.cited ? "ink" : ""}`}>
                  {item.cited ? "답변에서 인용" : "검색됨 · 미인용"}
                </span>
              </div>
              <div className="meta-row">
                <span>공시 ID {item.doc_id}</span>
                <span>{item.section_title}</span>
                <span>유사도 {item.score?.toFixed(3) ?? "—"}</span>
              </div>
              <p className="excerpt">{item.excerpt}</p>
              <div className="meta-row">
                <span>{item.filing_type ?? "공시 유형 미제공"}</span>
                {safeSource(item.source_url) ? (
                  <a
                    href={safeSource(item.source_url)!}
                    target="_blank"
                    rel="noreferrer"
                  >
                    SEC 원문
                  </a>
                ) : (
                  <span>원문 링크 미제공</span>
                )}
              </div>
            </article>
          ))}
        </section>
      ))}
    </section>
  );
}
export function CitedText({
  text,
  items,
  prefix,
}: {
  text: string;
  items: EvidenceItem[];
  prefix: string;
}) {
  const linked = text.replace(/\[(\d+)\](?!\()/g, (part, number: string) =>
    items[Number(number) - 1]?.cited
      ? `${part}(#${prefix}-evidence-${number})`
      : part,
  );
  return (
    <div className="analysis-text">
      <ReactMarkdown
        skipHtml
        components={{
          a: ({ href, children }) => {
            const number = Number(href?.split("-evidence-")[1]);
            if (
              href !== `#${prefix}-evidence-${number}` ||
              !items[number - 1]?.cited
            )
              return <span>{children}</span>;
            return (
              <a
                className="citation-link"
                href={href}
                onClick={() =>
                  document
                    .getElementById(`${prefix}-evidence-${number}`)
                    ?.focus()
                }
                aria-label={`인용 근거 ${number} 확인`}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {linked}
      </ReactMarkdown>
    </div>
  );
}
