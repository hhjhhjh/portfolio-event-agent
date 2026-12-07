import logging
import math
from dataclasses import dataclass
from time import monotonic

import httpx

from backend.config import Settings
from backend.vectors import checked_vector

TIMEOUT_SECONDS = 300
MAX_INPUT_BYTES = 48_000
MAX_OUTPUT_TOKENS = 1024
GEMINI_MAX_OUTPUT_TOKENS = 4096  # 생각 토큰이 출력 한도에 포함되는 모델에서 JSON이 잘리지 않게 함
logger = logging.getLogger(__name__)
EMBEDDING_MODEL = "bge-m3"


class LLMTimeout(TimeoutError):
    pass


def embed(text: str, *, settings: Settings | None = None) -> list[float]:
    """Embed one retrieval question with the same model used for v2 chunks."""
    settings = settings or Settings.from_environment()
    if not isinstance(text, str) or not text.strip() or len(text.encode("utf-8")) > MAX_INPUT_BYTES:
        raise LLMError("임베딩 질문의 내용과 길이를 확인하세요.")
    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS, trust_env=False) as client:
            response = client.post(settings.ollama_base_url.rstrip("/") + "/api/embed", json={
                "model": EMBEDDING_MODEL, "input": [text],
            })
        response.raise_for_status()
        data = response.json()
        vectors = data.get("embeddings") if isinstance(data, dict) else None
        if not isinstance(vectors, list) or len(vectors) != 1:
            raise ValueError
        vector = checked_vector(vectors[0])
        norm = math.hypot(*vector)
        return [number / norm for number in vector]
    except httpx.TimeoutException:
        raise LLMTimeout("임베딩 요청 시간이 초과되었습니다.") from None
    except (httpx.HTTPError, httpx.InvalidURL, ValueError):
        raise LLMError("Ollama bge-m3에서 유효한 1024차원 임베딩을 받지 못했습니다.") from None


class LLMConfigurationError(Exception):
    pass


class LLMError(Exception):
    def __init__(self, message, *, provider=None, upstream_status=None):
        super().__init__(message)
        self.provider = provider if provider in ("gemini", "ollama") else None
        self.upstream_status = upstream_status if type(upstream_status) is int and 100 <= upstream_status <= 599 else None


def public_error_details(error, default_message):
    """Return fixed messages and numeric metadata; never expose upstream error text."""
    messages = {
        400: "Gemini가 요청 형식을 거절했습니다. 모델과 요청 설정을 확인하세요.",
        401: "Gemini 인증과 API 접근 권한을 확인하세요.",
        403: "Gemini 인증과 API 접근 권한을 확인하세요.",
        404: "Gemini 모델 이름과 API 경로를 확인하세요.",
        429: "Gemini 요청 한도에 걸렸습니다. API 사용량과 할당량을 확인하세요.",
    }
    if error.provider != "gemini":
        return {"detail": default_message}
    message = messages.get(error.upstream_status, "Gemini 응답을 생성하거나 검증하지 못했습니다.")
    if error.upstream_status in (408, 500, 502, 503, 504):
        message = "Gemini 서버가 요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요."
    return {"detail": message, "provider": error.provider, "upstream_status": error.upstream_status}


@dataclass(frozen=True)
class Generation:
    text: str
    model: str


def generate(settings: Settings, prompt: str, *, schema: dict | None = None) -> Generation:
    """schema(JSON 스키마)를 주면 그 형식의 JSON만 출력하게 하고 temperature 0으로 호출한다."""
    if len(prompt.encode("utf-8")) > MAX_INPUT_BYTES:
        raise LLMError("LLM 입력이 길이 제한을 초과했습니다.")
    started = monotonic()
    provider = settings.llm_provider
    try:
        if provider == "ollama":
            result, output_tokens = _ollama(settings, prompt, schema)
        elif provider == "gemini":
            result, output_tokens = _gemini(settings, prompt, schema)
        else:
            raise LLMConfigurationError("LLM_PROVIDER는 ollama 또는 gemini여야 합니다.")
        if not isinstance(result.text, str) or not result.text.strip():
            raise LLMError("LLM이 빈 응답을 반환했습니다.")
    except (LLMError, LLMConfigurationError, LLMTimeout) as error:
        logger.warning("LLM request failed provider=%s upstream_status=%s duration=%.2fs",
                       provider, getattr(error, "upstream_status", None), monotonic() - started)
        raise
    logger.info("LLM request completed provider=%s duration=%.2fs output_tokens=%s",
                provider, monotonic() - started, output_tokens)
    return Generation(result.text.strip(), result.model)


def _ollama(settings: Settings, prompt: str, schema: dict | None = None) -> tuple[Generation, int | None]:
    if not settings.ollama_model:
        raise LLMConfigurationError("OLLAMA_MODEL을 설정하세요.")
    url = settings.ollama_base_url.rstrip("/") + "/api/generate"
    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS, trust_env=False) as client:
            response = client.post(url, json={
                "model": settings.ollama_model,
                "prompt": prompt,
                "stream": False,
                "options": {"num_predict": MAX_OUTPUT_TOKENS, **({"temperature": 0} if schema else {})},
                **({"format": schema} if schema else {}),
            })
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict) or data.get("error"):
            raise ValueError
        model = data.get("model")
        if not isinstance(model, str) or not model:
            model = settings.ollama_model
        return Generation(data.get("response"), model), data.get("eval_count")
    except httpx.TimeoutException:
        raise LLMTimeout("Ollama 요청 시간이 초과되었습니다.") from None
    except (httpx.HTTPError, httpx.InvalidURL, ValueError):
        raise LLMError("Ollama에서 분석 응답을 받지 못했습니다.") from None


def _gemini(settings: Settings, prompt: str, schema: dict | None = None) -> tuple[Generation, int | None]:
    if not settings.gemini_api_key or not settings.gemini_model:
        raise LLMConfigurationError("GEMINI_API_KEY와 GEMINI_MODEL을 설정하세요.")
    try:
        from google import genai
        from google.genai import errors, types
    except ImportError:
        raise LLMConfigurationError("Gemini 의존성을 설치하세요.") from None

    try:
        with genai.Client(
            vertexai=False,
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(
                timeout=TIMEOUT_SECONDS * 1000,
                retry_options=types.HttpRetryOptions(
                    attempts=3, initial_delay=2, max_delay=8, exp_base=2,
                    http_status_codes=[408, 429, 500, 502, 503, 504],
                ),
            ),
        ) as client:
            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    max_output_tokens=GEMINI_MAX_OUTPUT_TOKENS,
                    **({"response_mime_type": "application/json", "response_json_schema": schema,
                        "temperature": 0} if schema else {}),
                ),
            )
        if response is None:
            raise LLMError("Gemini가 빈 응답을 반환했습니다.")
        usage = response.usage_metadata
        return (Generation(response.text or "", response.model_version or settings.gemini_model),
                usage.candidates_token_count if usage else None)
    except httpx.TimeoutException:
        raise LLMTimeout("Gemini 요청 시간이 초과되었습니다.") from None
    except errors.APIError as error:
        raise LLMError("Gemini에서 분석 응답을 받지 못했습니다.", provider="gemini",
                       upstream_status=getattr(error, "code", None)) from None
    except httpx.HTTPError as error:
        response = getattr(error, "response", None)
        raise LLMError("Gemini에서 분석 응답을 받지 못했습니다.", provider="gemini",
                       upstream_status=response.status_code if response is not None else None) from None
    except ValueError:
        raise LLMError("Gemini 응답 형식 또는 요청 설정을 확인하세요.", provider="gemini") from None
