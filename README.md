# Portfolio Event Agent

**포트폴리오의 주가 급변 사건을 SEC 공시와 함께 살펴보는 금융 리서치 워크스페이스입니다.**

기관의 공개 보유 내역에서 분석할 종목과 사건을 탐색하고, 가격 변동과 관련 공시를 한 화면에서 확인합니다. 공시를 검색해 브리핑을 생성하는 RAG(Retrieval-Augmented Generation, 검색 증강 생성)를 사용하며, 답변의 인용 근거와 금액·비율 대조 결과를 함께 보여줍니다. 연구자는 생성된 설명을 읽는 데서 그치지 않고 어떤 공시를 참고했는지 직접 확인할 수 있습니다.

[FINE 팀 프로젝트](https://github.com/eunjihan-1207/FINE)의 데이터 파이프라인·RAG·평가를 기반으로 개발한 독립 저장소입니다. 기존 Streamlit 화면을 React·TypeScript 워크스페이스로 전환하고, FastAPI에서 화면과 API를 함께 제공하도록 구성했습니다. 기존 팀 구현과 이 저장소의 고도화 범위는 [출처와 기여 문서](docs/ATTRIBUTION.md)에 구분했습니다.

[시연 영상 보기](https://www.youtube.com/watch?v=De2iVZ2Ta2U)

영상 플레이어의 자막 버튼이나 설정에서 자막을 켜고 시청할 수 있습니다.

![합성 데이터로 실행한 이벤트 탐색 화면](docs/screenshots/overview-v2.jpg)

## 주요 기능

| 기능 | 사용 경험 |
|---|---|
| 급변 사건 탐색 | 종목·기간을 필터링하고 수익률·추정 기여도로 정렬해 분석할 사건을 선택합니다. |
| 사건 분석 | 종목과 시장의 가격·상대 성과를 확인하고 같은 사건·모델의 RAG와 Baseline 결과를 비교합니다. |
| 공시 근거 확인 | 브리핑의 인용을 선택해 공시 조각으로 이동하고 모델 검토·수치 대조·처리 과정을 확인합니다. |
| 공시 질의응답 | 선택한 사건의 후보 공시를 대상으로 질문하고 답변 가능 여부와 인용 근거를 확인합니다. 각 질문은 독립적으로 실행됩니다. |
| 평가 결과 탐색 | 기존 FINE 평가의 모델별 집계·실패 사례·평가 조건을 살펴봅니다. |

Baseline은 벡터 검색 없이 사건 수치·가격·후보 공시 발췌로 분석하는 비교 방식입니다.

기본 실행은 **합성 데이터 데모**입니다. DB나 모델 자격 증명 없이 화면을 둘러볼 수 있습니다. 아래 비교 화면도 합성 예시이며 실제 금융 데이터나 실시간 모델 결과가 아닙니다. 평가 화면은 별도로 기존 팀 프로젝트의 저장 결과를 표시합니다.

![합성 사건의 RAG와 Baseline 비교](docs/screenshots/event-analysis-v2.jpg)

## 데이터 범위

**실제 분석에는 사전에 수집·적재한 약 1년간의 과거 데이터를 사용하며, 최신 주가·공시의 자동 수집·갱신은 지원하지 않습니다.** 아래 기간은 2026년 12월 7일에 확인한 보관 CSV 기준입니다.

| 데이터 | 보관 범위 |
|---|---|
| 주가 | 2025-09-15 ~ 2026-10-27 |
| 분석 대상 사건(계산 완료) | 2025-11-13 ~ 2026-10-27 |
| 13F 보유 내역 | 2025년 3분기 ~ 2026년 2분기 |

Live Mode는 연결된 DB의 저장 데이터를 조회해 실제 모델로 분석하는 방식입니다. 분석 범위는 적재된 데이터에 따라 달라지며 서비스 자체에 1년 제한을 두지는 않습니다. 위 기간은 합성 데모와 기존 평가 결과의 범위와 구분합니다.

## 분석 흐름

사건을 선택하면 저장된 가격과 SEC 8-K 공시를 조회합니다. RAG는 후보 공시에서 관련 조각을 검색해 브리핑을 작성한 뒤 인용·금액·비율을 대조하고 모델 검토를 수행합니다. 필요하면 한 번 재작성하며, 근거가 없으면 모델을 호출하지 않고 분석을 보류합니다. 최종 결과에는 브리핑과 함께 근거·검토 상태·보류 사유를 표시합니다.

```mermaid
flowchart LR
    Event[급변 사건 선택] --> Context[가격 · 후보 공시 조회]
    Context --> Search[공시 조각 검색]
    Search --> Evidence{근거 존재}
    Evidence -->|있음| Draft[브리핑 작성]
    Draft --> Check[인용 · 수치 대조와 모델 검토]
    Check --> Result[브리핑 · 근거 · 검토 결과]
    Evidence -->|없음| Abstain[모델 미호출 · 보류]
```

주가 분석에는 사건 당일 종가까지의 가격만 사용합니다. 차트에는 사후 확인을 위해 이후 가격도 구분해 표시합니다. 공시는 뉴욕시간 기준 7일 전 00:00 이상부터 사건 당일 09:30 미만까지 접수된 자료로 제한하며, 접수 시간대를 확인할 수 없는 공시는 제외합니다.

SEC 13F는 기관의 분기별 공개 보유 내역이고, 8-K는 기업의 주요 사건 공시입니다. 13F 기반 보유 비중과 추정 기여도는 실제 사건 당일의 포지션·운용 성과를 의미하지 않습니다. 공시와 주가 변동의 관련 가능성을 검토하며 인과관계를 확정하지 않습니다. 상세 조건은 [시점 정합성 설계](docs/TEMPORAL_INTEGRITY.md)에 있습니다.

## 기술 구성

| 구분 | 구성 |
|---|---|
| 프론트엔드 | React, TypeScript, Vite, Tailwind CSS, ECharts, TanStack Query를 사용합니다. |
| API와 서비스 | FastAPI가 React 빌드와 API를 같은 포트에서 제공하고, 공통 분석 서비스가 기존 CLI와 분석 로직을 연결합니다. |
| 검색과 생성 | PostgreSQL·pgvector와 Ollama의 bge-m3로 공시를 검색하고, Ollama 또는 Gemini로 답변을 생성합니다. LangGraph로 RAG의 검토·재작성을 처리합니다. |
| 실행과 검증 | Docker의 다단계 빌드, pytest, Vitest, TypeScript·ESLint 검사와 GitHub Actions를 구성했습니다. |

DB 연결 정보와 모델 키는 백엔드에서만 사용합니다. API 계약과 내부 구조는 [아키텍처 문서](docs/ARCHITECTURE.md)에서 확인할 수 있습니다.

## 폴더 구조

백엔드와 프론트엔드는 실행 환경과 의존성이 달라 각각의 디렉터리에서 관리합니다. 브라우저 화면은 `frontend/src/`에, 공통 분석과 데이터 처리는 `backend/`에 있습니다.

```text
backend/       FastAPI, 분석 서비스, RAG, 데이터 파이프라인, 테스트
frontend/      React·TypeScript 화면과 프론트엔드 테스트
demo_data/     외부 연결 없이 사용하는 합성 데모
eval/          기존 팀 평가 코드와 저장 결과
dev_data/      기존 평가용 사건·질문 자료
scripts/       데이터 감사 실행 도구
docs/          아키텍처, 평가, 출처, 검증 기록
```

## 빠른 시작

Python 3.13과 Node.js 22.12 이상이 필요합니다. 저장소 루트에서 실행합니다.

```sh
python3.13 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt -c backend/requirements-lock.txt
npm --prefix frontend ci
npm --prefix frontend run build
APP_MODE=demo .venv/bin/uvicorn backend.web:app --host 127.0.0.1 --port 8000 --workers 1
```

[로컬 워크스페이스](http://127.0.0.1:8000)에서 사건을 선택하고 분석·공시 질의응답·평가 화면을 확인합니다. 위 명령은 기존 `.env`가 있어도 Demo Mode로 실행합니다. 데모에서는 DB·임베딩·생성 모델을 호출하지 않습니다.

Docker가 실행 중이면 다음 명령으로 같은 데모를 실행할 수 있습니다. 이미지에는 React 빌드와 Gemini SDK가 포함되며 DB와 Ollama는 별도 서비스입니다.

```sh
APP_MODE=demo docker compose up --build
```

프론트엔드를 수정할 때는 백엔드를 켜 둔 상태에서 `npm --prefix frontend run dev`를 실행합니다. Vite는 `/api` 요청을 FastAPI로 전달합니다. `API_DOCS=true`일 때 [API 문서](http://127.0.0.1:8000/docs)를 확인할 수 있습니다.

## 실제 데이터 연결

`.env.example`을 참고해 저장소 루트의 `.env`를 설정하고 `APP_MODE=live`로 실행합니다. 이미 설정 파일이 있다면 필요한 항목만 수정합니다.

| 설정 | 용도 |
|---|---|
| `DATABASE_URL`, `DATABASE_SCHEMA`, `DATABASE_COLUMNS` | 읽기 전용 PostgreSQL 연결과 실제 테이블의 컬럼 매핑을 설정합니다. 가격의 `value`에는 수정 종가 컬럼을 연결합니다. |
| `OLLAMA_BASE_URL` | 공시 검색용 bge-m3가 설치된 Ollama 주소를 설정합니다. 로컬은 `http://127.0.0.1:11434`, Docker는 `http://host.docker.internal:11434`를 사용합니다. |
| `LLM_PROVIDER` | 생성 제공자로 `ollama` 또는 `gemini`를 선택합니다. |
| `OLLAMA_MODEL` 또는 `GEMINI_API_KEY`, `GEMINI_MODEL` | 선택한 제공자의 생성 모델과 자격 증명을 설정합니다. |
| `ALLOWED_OLLAMA_MODELS`, `ALLOWED_GEMINI_MODELS` | 화면에서 추가로 선택할 모델을 쉼표로 구분해 설정합니다. |

**Gemini로 생성하더라도 검색에는 Ollama의 bge-m3가 필요합니다.** 로컬 Python에서 Gemini를 사용하려면 다음 의존성을 추가로 설치합니다. Docker 이미지에는 이미 포함됩니다.

```sh
.venv/bin/pip install -r backend/requirements-gemini.txt -c backend/requirements-lock.txt
APP_MODE=live .venv/bin/uvicorn backend.web:app --host 127.0.0.1 --port 8000 --workers 1
```

Live에서는 실제 모델 요청에 따라 비용이 발생할 수 있습니다. 연결 실패는 오류로 표시하며 데모로 자동 전환하지 않습니다. 서버 시작 시 DB 스키마 변경이나 데이터 적재를 수행하지 않습니다.

## 평가와 검증 범위

평가 화면의 사건 분석 76건과 공시 질의응답 42문항은 **기존 FINE 팀 프로젝트의 저장 결과**입니다. 현재 서비스의 성능을 새로 측정한 값으로 제시하지 않습니다. 평가 라벨은 자동 생성 초안이며 사람이 확정한 정답이 아닙니다. 집계 방법·모델별 결과·실패 사례는 [평가 문서](docs/EVALUATION.md)에 있습니다.

고도화 이후에는 실제 DB·Ollama·Gemini 연결과 Docker 실행을 별도로 확인했습니다. 세 사건의 소규모 검증에서는 NVDA의 브리핑 생성과 MSFT·IVV의 정상 보류를 확인했습니다. 이 검증은 전체 금융 분석 정확도나 검색 성능 평가를 대신하지 않습니다. 실행별 증거와 한계는 [고도화 기록](docs/ENHANCEMENTS.md), 데이터의 누락·시간 조건은 [데이터 감사 기록](docs/DATA_AUDIT.md)에 보관했습니다.

인용 금액·비율의 일치와 모델 검토 PASS는 답변 전체의 사실성을 보장하지 않습니다. 현재는 로컬 시연용 서비스이며 사용자 인증·사용자별 데이터 격리·공개 운영을 위한 호출량 제한을 제공하지 않습니다. 한 프로세스와 한 worker 실행을 기본으로 합니다. Hybrid Search·reranker·표 검색 등 RAG 성능 개선은 후속 범위입니다.

## 개발 검증

```sh
.venv/bin/pip install -r backend/requirements-lock.txt
.venv/bin/python -m pytest backend/tests -q
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
docker compose config --quiet
```

GitHub Actions도 백엔드 테스트와 프론트엔드 타입·린트·테스트·빌드를 실행하도록 구성했습니다. 실제 DB와 외부 모델을 사용하는 검증은 기본 테스트와 분리합니다.

## 프로젝트 출처와 문서

| 구분 | 구현 범위 |
|---|---|
| 기존 FINE 팀 프로젝트 | SEC 데이터·가격 파이프라인, 벡터 검색, RAG·Baseline, 검토·재작성, 인용 수치 대조, CLI·Streamlit과 평가 코드·저장 결과를 구현했습니다. |
| 이 독립 저장소의 고도화 | React 워크스페이스, FastAPI 통합 서비스, 공시 인용 연결과 검증 표시, 분석 시점 조건 통일, 합성 데모와 Docker 실행 환경을 추가·개선했습니다. |

원본 기준 커밋은 `46c3c1e408cc50c760edca110dc74fe707604cc4`입니다. 기존 팀의 공동 구현과 신규 고도화를 구분하며, 원본·Fork는 수정하지 않습니다. [기존 README](docs/original/README.md)와 `eval/README.md`는 가져온 시점의 구현·평가 자료로 보존합니다. 현재 실행 방법은 이 문서의 빠른 시작을 따릅니다.
