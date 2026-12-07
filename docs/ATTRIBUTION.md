# 원본 출처와 기여

이 독립 저장소는 FINE 대학 팀 프로젝트의 공동 구현을 기반으로 합니다. 이번 고도화는 기존 팀원들의 데이터 수집·검색·검증·평가 기여를 대체하거나 개인 단독 개발로 바꾸지 않습니다.

## 가져온 기준

원본 저장소는 [eunjihan-1207/FINE](https://github.com/eunjihan-1207/FINE)입니다. 가져온 기준 커밋은 `46c3c1e408cc50c760edca110dc74fe707604cc4`이며 제목은 `docs: clarify project overview, evaluation limits and setup`입니다.

로컬 FINE 체크아웃의 Git 추적 파일만 2026년 12월 4일에 복사했습니다. 원본의 `.git`, 가상환경, 실제 `.env`, 미추적 문서를 복사하지 않았습니다. 원본과 Fork에 수정하거나 Push하지 않았습니다. 파일별 가져온 내용의 SHA-256은 `docs/original/source-manifest.json`에 기록했습니다.

원본 커밋 이력에서 확인한 기여자 이름은 `jeonghyun Hwang`, `hyemin-hub`, `eunjihan-1207`입니다. 이름은 확인한 Git author 표기이며 역할의 크기나 기여 비율을 추정한 값이 아닙니다. 자세한 기여는 원본 저장소의 커밋 기록으로 확인해야 합니다. 이메일 등 개인 연락처는 새 문서나 데모에 복사하지 않았습니다.

## 기존 팀 구현

기존 구현에는 SEC 13F·8-K와 가격 데이터의 활용, DB 컬럼 매핑, pgvector 검색, bge-m3 임베딩, 후보 공시 및 뉴욕시간 제한, RAG 프롬프트와 파서, 인용 금액·비율 대조, 답변 보류, Baseline, LangGraph 검토와 한 번 재작성, Streamlit, CLI, 평가 코드와 저장 CSV가 포함됩니다.

기존 파이프라인·SQL·평가 코드·데이터·저장 결과를 유지했습니다. 분석 입력의 시간 조건과 공시 적격성 검사는 고도화 과정에서 수정했습니다. React 전환 후 사용하지 않는 Streamlit 화면과 전용 화면 테스트는 제거했으며 백엔드 회귀 테스트와 React 테스트를 유지합니다. 가져온 README와 상태 문서는 `docs/original/`에서 역사적 자료로 보존합니다.

## 이번 고도화

새 구현은 공통 분석 서비스, FastAPI 워크스페이스 API와 응답 스키마, React·TypeScript 화면, ECharts 비교 차트, 인용 연결, 검토 상태 표시, 독립 질의응답 이력, 원본 CSV 평가 대시보드, 합성 Demo Mode, 통합 실행 환경, 테스트와 GitHub Actions, 이 출처 문서를 포함합니다.

CLI의 분석과 질의응답은 공통 서비스로 옮겼지만 평가 전용 조건과 파서·검토 규칙은 유지했습니다. 기존 HTTP API 모듈은 호환성 검증용으로 보존하고 새 서비스의 권장 진입점을 별도로 두었습니다. 상세 변경 근거는 `docs/ENHANCEMENTS.md`와 `docs/ARCHITECTURE.md`에 있습니다.
