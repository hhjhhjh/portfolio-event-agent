# 서비스 아키텍처

이 문서는 새 워크스페이스의 설계 근거와 계약을 설명합니다. 실행 상태와 금융 평가의 성공 여부는 설계에서 추정하지 않으며 테스트 결과와 저장된 평가를 각각 확인해야 합니다.

## 실행 경로

`backend.web:app`은 React 빌드와 `/api/v1` API를 같은 FastAPI 프로세스에서 제공합니다. 개발 중에는 Vite가 `/api`를 FastAPI로 전달합니다. 브라우저에는 DB 주소·LLM 키를 제공하지 않습니다. API 응답은 Pydantic, 프론트엔드의 수신 데이터는 Zod로 검사합니다.

Live 분석과 `rag_local.run()`은 `backend/services/analysis.py`의 공통 서비스를 사용합니다. RAG는 기존 `backend/graph.py`를 실행하고 Baseline은 기존 `backend/analysis.py`를 호출합니다. `rag_local.ask()`와 HTTP 질의응답은 같은 독립 질문 함수를 호출합니다. Provider와 모델은 immutable Settings의 요청별 사본으로 전달합니다. 프로세스 환경변수는 바꾸지 않습니다.

원본 `backend.main:app`은 기존 클라이언트와 원본 테스트의 동작을 확인하기 위해 보존했습니다. 그 모듈의 옛 RAG 흐름은 새 서비스의 권장 진입점이 아닙니다. 새 서버의 루트 `/events`는 목록 배열 계약을 유지하고 `/events/{id}/analyze?mode=baseline`도 지원합니다. 새 UI는 페이지 정보가 포함된 `/api/v1/events`와 JSON 분석 요청을 사용합니다.

화면은 `frontend/src/`의 React 앱으로 제공합니다. 이전 Streamlit 화면과 전용 의존성·화면 테스트는 제거했습니다. CLI와 평가가 사용하는 백엔드 모듈은 유지합니다. 가져온 시점의 실행 방법은 `docs/original/`과 `eval/README.md`의 역사적 기록이며 현재 실행 안내는 루트 README를 따릅니다.

## API 계약

| 경로 | 계약 |
|---|---|
| `GET /api/v1/health` | 실행 모드와 DB 상태를 반환합니다. Demo는 DB가 필요 없으며 Live 미설정은 503입니다. |
| `GET /api/v1/events` | 종목·기간·정렬·페이지를 받아 목록과 총 건수·종목·조회 기간을 반환합니다. |
| `GET /api/v1/events/{event_id}` | 공개 사건 필드만 반환하고 내부 후보 공시 ID는 노출하지 않습니다. |
| `GET /api/v1/events/{event_id}/prices` | 종목과 IVV의 저장 가격을 분리해 반환합니다. 없는 날짜를 생성하지 않습니다. |
| `GET /api/v1/events/{event_id}/filings` | 후보 공시 메타데이터와 뉴욕시간 검색 범위, 질문 예시를 반환합니다. |
| `POST /api/v1/events/{event_id}/analyze` | `mode`, `provider`, `model`을 받아 분석·근거·검토·수치 대조·trace·실행 메타데이터를 반환합니다. |
| `POST /api/v1/events/{event_id}/qa` | 최대 300자의 독립 질문과 모델 선택을 받아 답변 가능 여부·근거·수치 대조를 반환합니다. |
| `GET /api/v1/models` | 서버에서 허용한 모델 목록을 반환합니다. 모델을 외부에서 자동 탐색하거나 다운로드하지 않습니다. |
| `GET /api/v1/evaluation/summary` | 원본 평가 CSV에서 집계한 결과와 한계를 반환합니다. |
| `GET /api/v1/evaluation/results` | 저장 결과를 평가 종류·모델·실패 여부·페이지로 조회합니다. |

전체 필드와 제약의 정의는 `backend/schemas.py`와 개발 서버의 `/docs`입니다. HTTP 422는 입력 오류, 404는 없는 사건, 409는 준비 미완료 또는 같은 요청 실행 중, 503은 DB·모델 설정 문제, 502는 생성·검증 실패, 504는 요청 시간 초과를 뜻합니다. 검색 근거가 없을 때는 정상 응답 안에서 보류를 표시합니다. 오류 응답에는 원본 예외나 요청 입력을 복사하지 않습니다.

## RAG와 검토

```mermaid
flowchart TD
    Detect[사건 조회] --> Search[기존 bge-m3 · pgvector 검색]
    Search --> Select[30개 중 후보 공시 조각 최대 5개]
    Select --> Evidence{선택한 근거가 있는가}
    Evidence -->|없음| Abstain[모델 미호출 · 보류]
    Evidence -->|있음| Write[브리핑 작성]
    Write --> Validate[기존 파서 · 인용 · 수치 대조]
    Validate --> Review[모델 검토]
    Validate -->|형식 · 수치 오류| Rewrite[남은 기회가 있으면 재작성]
    Review -->|FAIL| Rewrite
    Rewrite --> Write
    Review --> Finish[최종 검토와 trace 반환]
    Abstain --> Finish
```

재작성은 사유와 관계없이 최대 한 번입니다. 최종 검토가 FAIL이면 UI는 경고와 사유를 표시합니다. 분석을 검증된 결과로 표현하지 않습니다. 별도의 에이전트나 도구 실행 권한을 추가하지 않았습니다. 원문 안의 지시는 기존 프롬프트에서 자료로 취급하고, 생성 HTML은 실행하지 않습니다.

질의응답은 기존 `parse_qa()`의 인용·수치 검증과 최대 한 번의 수치 재작성을 유지합니다. 별도의 의미 검토 모델이나 멀티턴 추론을 추가하지 않았습니다. UI의 모델 검토 부재와 숫자 대조 결과는 서로 다른 정보입니다.

## 금융 데이터 계약

`db._public_event()`가 DB의 소수 수익률을 퍼센트로 변환합니다. `ret`, `mkt_ret`, `abn_ret`는 UI에서 다시 곱하지 않습니다. `holding_weight`만 소수 비율에서 퍼센트로 변환합니다. `contribution`과 `contrib_bp`는 같은 bp 값을 유지합니다. bp는 0.01%p를 뜻하는 기여도 단위입니다. 결측값은 `null`과 화면의 `—`로 유지합니다.

가격은 DB의 컬럼 매핑에서 지정한 값을 사용합니다. 상대 성과는 양쪽에 양수 가격이 있는 첫 공통 날짜를 100으로 정규화합니다. 공통 기준일이 없으면 정규화를 보류하며 가격 보기로 전환할 수 있습니다. 양쪽 날짜의 합집합으로 표를 만들되 없는 값은 선으로 연결하지 않습니다. 사건 이후의 가격은 사후 확인용이며 모델 검색 시점과 구분합니다.

검색의 시간 경계는 사건 당일 뉴욕시간 09:30 미만, 7일 전 00:00 이상입니다. `db.search_chunks()`의 SQL과 청크 선택 알고리즘은 유지합니다. 그 전에 `temporal.candidate_scope()`가 후보 형식·원본 존재·종목·시간대·허용 구간을 검증하며 Baseline·일반 RAG·질의응답과 공시 목록이 같은 적격 후보를 사용합니다. 날짜의 일광절약시간 처리는 `America/New_York`를 사용합니다.

가격 조회 결과는 `chart_prices`와 호환 필드 `prices`로 보존하고, `analysis_prices`에는 사건 날짜 이하의 가격만 복사합니다. 생성·검토·재작성과 레거시 API·CLI에 같은 제한을 적용하며 프롬프트 생성 단계에서도 다시 검사합니다. 이벤트는 명시한 허용 필드만 복사하므로 `ret_d1`과 알 수 없는 필드가 전달되지 않습니다. `rag7d`는 후보 제한이 없는 별도 경로이지만 현재 공통 미래 주가 차단을 따릅니다. 과거 저장 결과와 같은 프롬프트 조건으로 표현하지 않습니다.

`temporal_context`는 분석 기준일·주가 개수·공시 검색 구간을, `candidate_integrity`와 `evidence_reason`은 후보 적격성과 근거 부족 원인을 반환합니다. `holding_context`는 13F 기준일·공시일·accession·확인한 SEC 접수 시각과 검증 범위를 표시합니다. 작은 공개 메타데이터는 `backend/data/sec_verification.json`에 두며 누락 공시나 청크를 대신하지 않습니다. DB 값은 수정하지 않습니다. 계약과 검증 한계는 [시점 정합성 설계](TEMPORAL_INTEGRITY.md)에 있습니다.

## 모드와 세션

Demo 저장소는 합성 JSON만 읽습니다. DB 초기화·LLM·임베딩을 호출하지 않습니다. Live 오류를 Demo로 대체하는 fallback은 없습니다. 평가 CSV는 두 모드 모두 별도 아카이브로 읽고 프롬프트나 검색 정답에 전달하지 않습니다.

분석 결과와 질문 이력의 키는 사건 ID, Provider, 모델, 실행 모드입니다. React Query의 메모리 캐시에 보관하며 새로고침하면 사라집니다. 모델을 바꿀 때 기존 결과를 새 모델의 답변으로 표시하지 않습니다. 생성 요청은 자동 재시도하지 않습니다.

UI는 분석 중 버튼을 비활성화하고 서버는 동일한 실행 중 요청을 거절합니다. 서버의 보호 범위는 단일 프로세스입니다. 여러 worker·사용자 인증·분산 잠금·공개 운영을 추가하지 않았으므로 로컬 한 worker 실행을 기본으로 합니다.

## 실행 환경

Docker의 Node 단계는 React를 빌드하고 Python 단계는 FastAPI와 결과 파일을 포함합니다. 런타임은 일반 사용자 권한으로 실행합니다. `.dockerignore`는 `.env`, Git 메타데이터, 가상환경, 로컬 설정, `local_data/`와 로컬 리뷰 기록을 제외합니다. 기본 컨테이너는 Demo이며 Ollama나 DB를 만들지 않습니다. Apple Silicon과 Linux용 기반 이미지를 선택했지만 실제 컨테이너 실행 증거와는 구분해야 합니다.

개발 서버의 정적 파일 제공은 [FastAPI 공식 문서](https://fastapi.tiangolo.com/tutorial/static-files/)를, 개발 프록시는 [Vite 공식 문서](https://vite.dev/config/server-options)를 따릅니다. 생성 요청의 상태와 자동 재시도 정책은 [TanStack Query 공식 문서](https://tanstack.com/query/latest/docs/framework/react/guides/mutations)를 참고했습니다.
