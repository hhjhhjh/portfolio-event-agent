# Portfolio Event Agent

포트폴리오의 주가 급변 사건을 탐색하고 SEC 공시의 근거와 분석 검증 결과를 확인하는 금융 리서치 워크스페이스입니다. FINE 대학 팀 프로젝트의 백엔드·데이터 파이프라인·평가를 바탕으로 React 화면과 FastAPI 서비스 계층을 추가했습니다. 기존 팀의 구현을 개인 단독 성과로 주장하지 않습니다.

기본 실행은 **합성 데이터 데모**입니다. 자격 증명 없이 화면을 확인할 수 있습니다. 데모의 사건·가격·공시·브리핑·문답은 실제 금융 데이터나 실시간 모델 결과가 아닙니다. 평가 화면에는 기존 팀 프로젝트의 저장 결과만 표시합니다.

![합성 데이터로 실행한 이벤트 탐색 화면](docs/screenshots/overview-v2.jpg)

## 실행 방법

Python 3.13과 Node.js 22.12 이상이 필요합니다. 저장소 루트에서 다음 명령을 실행합니다.

```sh
python3.13 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt -c backend/requirements-lock.txt
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/uvicorn backend.web:app --host 127.0.0.1 --port 8000 --workers 1
```

[로컬 워크스페이스](http://127.0.0.1:8000)에서 시작합니다. `.env`가 없으면 새 진입점은 Demo Mode로 실행됩니다. [개발용 API 문서](http://127.0.0.1:8000/docs)에서 요청·응답 스키마를 확인할 수 있습니다.

Docker가 실행 중이면 `docker compose up --build`로 같은 포트의 통합 서비스를 실행할 수 있습니다. 프론트엔드는 다단계 빌드에서 생성되고 FastAPI가 배포 파일과 API를 함께 제공합니다. 별도 프론트엔드 운영 서버나 DB 컨테이너는 필요하지 않습니다.

개발 중에는 위 백엔드와 별도로 `npm --prefix frontend run dev`를 실행합니다. Vite의 `/api` 요청은 로컬 FastAPI로 전달됩니다. 브라우저는 DB나 LLM에 직접 접근하지 않습니다.

## 분석 화면

| 화면 | 사용 방법 |
|---|---|
| 이벤트 탐색 | 종목·날짜를 필터링하고 수익률 또는 기여도로 정렬합니다. 사건을 선택하면 분석 화면으로 이동합니다. |
| 급변 사건 분석 | 가격과 상대 성과를 확인하고 같은 사건·모델의 RAG와 Baseline을 비교합니다. |
| 공시 근거 및 검증 | 분석문 인용 번호를 누르면 해당 조각으로 이동합니다. 검색 결과 중 인용한 조각과 인용하지 않은 조각을 구분합니다. |
| 공시 질의응답 | 선택한 사건의 후보 공시 안에서 질문합니다. 문답은 각각 독립 실행되며 화면의 이력을 모델에 전달하지 않습니다. |
| 평가 및 실험 | 원본 CSV의 모델별·유형별 집계와 실패 사례, 평가 조건을 확인합니다. |

데모의 최신 DEMO 사건에는 저장된 문답이 있습니다. 이전 DEMO 사건에서는 검토 실패 경고를, SAMPLE 사건에서는 근거와 수치가 없는 상태를 확인할 수 있습니다. 합성 공시에 실제 SEC 공시 주소를 붙이지 않았습니다. Live Mode에서는 DB가 제공하는 SEC 원문 링크를 표시합니다.

![합성 사건의 RAG와 Baseline 비교](docs/screenshots/event-analysis-v2.jpg)

## Live Mode

`.env.example`을 `.env`로 복사하고 `APP_MODE=live`를 설정합니다. `DATABASE_URL`에는 읽기 전용 DB 계정을 사용하고 `DATABASE_COLUMNS`를 실제 컬럼에 맞춥니다. 가격의 `value`에는 비교에 사용할 수정 종가 컬럼을 연결해야 합니다. 서비스가 가격 조정을 다시 계산하지는 않습니다.

Ollama 생성 모델을 사용하려면 Ollama 주소와 모델을 설정합니다. Gemini 생성 모델을 사용하려면 키와 모델을 설정합니다. **Gemini로 답변을 생성해도 검색 임베딩에는 Ollama의 bge-m3가 필요합니다.** Gemini 의존성은 `.venv/bin/pip install -r backend/requirements-gemini.txt -c backend/requirements-lock.txt`로 설치합니다.

요청에서 선택 가능한 모델은 서버의 기본 모델과 `ALLOWED_OLLAMA_MODELS`, `ALLOWED_GEMINI_MODELS`의 쉼표 구분 목록으로 제한합니다. `/api/v1/models`는 설정 목록이며 서비스 연결 성공 여부를 확인한 결과는 아닙니다. 키와 DB 연결 문자열은 API에 반환하지 않습니다.

로컬 Ollama의 기본 주소는 `http://127.0.0.1:11434`입니다. Docker에서는 `http://host.docker.internal:11434`를 사용하며 Compose의 host-gateway 설정으로 Linux 호스트도 고려했습니다. 네트워크 접근과 모델 설치는 운영 환경에서 따로 확인해야 합니다. `CORS_ORIGINS`는 실제 프론트엔드 주소만 허용하도록 설정합니다.

Live 연결 실패 시 오류를 표시하며 데모 데이터로 전환하지 않습니다. DB 스키마 변경·삭제·적재는 서버 시작 과정에 포함하지 않았습니다.

2026년 12월 6일에 같은 NVDA 사건을 실제 DB·bge-m3·Gemini로 다시 실행해 HTTP 200, 최종 모델 검토 PASS, 수치 대조 7/7개 일치를 확인했습니다. API 처리 시간은 46.223초였고 실제 생성 요청은 3회 모두 성공했습니다. 이 단일 사건 확인을 전체 분석 정확도나 새 금융 평가로 표현하지 않습니다. 이전 502의 구체적인 원인은 당시 상태 코드가 남지 않아 확정하지 못했습니다. 이후 오류는 민감한 원문 없이 제공자와 숫자 상태 코드를 보존하도록 개선했습니다.

![실제 NVDA Live 브리핑 완료와 검토 결과](docs/screenshots/nvda-live-success-2026-12-06.jpg)

아래는 2026년 12월 5일에 실제 `2026-08-27:NVDA`를 조회한 Live 화면입니다. DB·bge-m3 연결과 가격·공시·13F 분석 조건 표시는 확인했습니다. 승인받은 RAG 실행은 Gemini 생성 3회째의 오류로 HTTP 502를 반환했습니다. 성공한 브리핑이나 새 성능 결과로 제시하지 않습니다. 이전 버전의 성공 결과로 화면을 채우지 않았습니다.

![실제 NVDA Live 조회와 분석 조건](docs/screenshots/nvda-live-v2.jpg)

이 캡처는 차트 경계 수정 후 생성 호출을 차단하고 실제 데이터를 다시 조회한 화면입니다. 앞선 실행의 [실제 생성 오류 캡처](docs/screenshots/nvda-live-error-v2.jpg)도 보존했습니다.

## 금융 데이터의 시간 기준

주가 분석은 급변일 종가를 기준으로 하며, 공시는 뉴욕시간의 7일 전 00:00 이상부터 당일 09:30 미만까지로 제한합니다. 서머타임을 반영하고 접수 시간대를 확인할 수 없는 공시는 제외합니다. Baseline·일반 RAG·질의응답에 같은 후보 적격성 검사를 적용합니다.

차트에는 급변일 전후 가격을 보존합니다. 이후 구간은 음영으로 구분하고 분석·검토·재작성 입력에는 급변일 이하의 가격만 전달합니다. 다음 거래일 수익률 `ret_d1`과 허용하지 않은 이벤트 필드는 프롬프트에서 제외합니다. 공시 검색 범위를 당일 장 마감까지 넓히는 비교 실험은 수행하지 않았습니다.

13F 기반 보유 비중과 포트폴리오 추정 기여도는 분기별 공개 보유 내역에서 얻은 값입니다. 실제 사건 당일의 포지션이나 운용 성과를 뜻하지 않습니다. 보유 기준일·공시일·SEC 접수 시각과 검증 상태는 분석 조건에서 확인할 수 있습니다. 모든 데이터에 대한 엄밀한 Point-in-Time 분석을 보장하지 않습니다.

로컬 CSV 감사에서는 9,195행과 후보 연결 101건을 독립 집계했습니다. 적격 연결 92건, 원본 누락 8건, 시간 조건 불충족 1건을 확인했습니다. 계산 완료 사건 327건의 보유 비중·추정 기여도를 재계산했고, 13F 공시일 사건 4건은 개장 전 공개를 확인했습니다. 누락 8-K 중 7건은 누락 단계의 추가 조사가 필요하고 1건은 검색 시간 범위 밖입니다. 데이터를 자동 보완하지 않았습니다.

[데이터 감사 기록](docs/DATA_AUDIT.md)에 출처·입력 해시·보완 절차를, [시점 정합성 설계](docs/TEMPORAL_INTEGRITY.md)에 입력 분리와 검증 계약을 정리했습니다. 원본 CSV 디렉터리를 지정해 재현합니다. 전체 DB 백업과 임베딩은 공개 저장소나 Docker 빌드에 포함하지 않습니다.

```sh
.venv/bin/python scripts/audit_data.py /absolute/path/to/local_data --output /tmp/portfolio-event-agent-audit.json
```

## 시스템 구조

```mermaid
flowchart LR
    React[React · TypeScript] --> API[FastAPI /api/v1]
    API --> Service[공통 분석 서비스]
    CLI[기존 CLI] --> Service
    Service --> Graph[LangGraph RAG]
    Service --> Baseline[기존 Baseline]
    Service --> QA[독립 공시 질의응답]
    Graph --> DB[PostgreSQL · pgvector]
    QA --> DB
    Graph --> LLM[Ollama · Gemini]
    API --> Demo[합성 데모 저장 데이터]
    API --> Evaluation[원본 평가 CSV 읽기]
```

설계 근거와 데이터 계약은 [아키텍처 문서](docs/ARCHITECTURE.md)에 있습니다. 기존 `backend.main:app`과 Streamlit 파일은 호환성·회귀 검증용으로 보존했습니다. 새 서비스의 실행 명령은 `backend.web:app`입니다. `rag7d`는 후보 제한이 없는 별도 실험 경로이며 현재는 공통 미래 주가 차단을 적용합니다. 기존 평가 코드와 저장 CSV는 보존했습니다.

## 평가 결과와 한계

원본 본 평가는 76건이며 정답 공시가 있다고 분류된 사건은 36건입니다. Gemini의 공시 수치 평균은 Baseline 0.31개와 RAG 3.83개입니다. 각각 응답을 생성하고 수치를 측정한 35건과 36건을 분모로 사용합니다. RAG의 인용 금액·비율은 145/145개가 일치했습니다. 이 값은 전체 분석 정확도 100%를 뜻하지 않습니다.

공시 질의응답 42문항 중 보류해야 하는 질문은 18/18건을 보류했습니다. 답변 가능 질문에는 12/24건만 답해 응답률이 50%였습니다. 인용 금액·비율은 35/35개가 일치했습니다. 라벨은 자동 생성 초안이며 사람이 확정한 정답이 아닙니다. 본 평가는 LangGraph 재작성 추가 전 결과이고 후보 공시 제한과 라벨의 관계 때문에 독립적인 검색 성능 평가로 해석할 수 없습니다.

이번 고도화에서 금융 평가를 재실행하지 않았습니다. [평가 문서](docs/EVALUATION.md)에서 집계 방법과 출처를 확인할 수 있습니다. Hybrid Search·reranker·표 조각 검색 등 Phase 5의 검색 성능 개선은 이번 범위에 포함하지 않았습니다.

## 검증 방법

```sh
.venv/bin/pip install -r backend/requirements-lock.txt
.venv/bin/python -m pytest backend/tests -q
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
docker compose config --quiet
```

GitHub Actions는 같은 백엔드 테스트와 프론트엔드 타입·린트·테스트·빌드를 실행합니다. 실제 DB나 유료 LLM을 호출하는 테스트는 기본 검증에 포함하지 않습니다. 이번 작업에서 실행한 검증과 검증 한계는 [고도화 기록](docs/ENHANCEMENTS.md)에 남겼습니다.

로컬 시연용 서비스이므로 인증·사용자별 데이터 격리·공개 서버의 호출량 제한을 제공하지 않습니다. 중복 요청 방지는 단일 프로세스의 실행 중 요청에 적용됩니다. 여러 worker나 외부 공개 운영을 지원한다고 주장하지 않습니다. 모델 검토의 PASS도 사실의 확정을 뜻하지 않습니다.

## 출처와 문서

원본은 [FINE 팀 프로젝트](https://github.com/eunjihan-1207/FINE)의 `46c3c1e408cc50c760edca110dc74fe707604cc4` 커밋을 기준으로 가져왔습니다. 원본에 라이선스 파일이 없어 재배포·공개 권한은 아직 확인하지 못했습니다. 이 저장소에 임의의 오픈소스 라이선스를 부여하지 않았습니다. 공개 전에 원저작자와 데이터의 재사용 권한을 확인해야 합니다.

[출처와 기여 문서](docs/ATTRIBUTION.md)는 기존 팀 구현과 이번 변경을 구분합니다. [기존 README](docs/original/README.md)와 [기존 상태 문서](docs/original/STATUS.md)는 가져온 시점의 역사적 자료로 보존하며 현재 실행 상태를 나타내지 않습니다.

`backend/`는 API·서비스·기존 RAG·파이프라인·테스트를, `frontend/src/`는 React 화면을 포함합니다. `demo_data/`는 합성 예시, `eval/`과 `dev_data/`는 기존 평가 코드와 저장 자료입니다. `docs/`는 아키텍처·평가·출처·고도화 기록을 포함합니다.
