import logging
from collections.abc import Sequence
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api import api_router
from app.api.dependencies import get_api_authorizer
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.middleware import configure_middleware
from app.core.observability import configure_logging, request_id_ctx
from app.schemas.common import ErrorResponse

settings = get_settings()
configure_logging(settings.log_level)
# Load the API keys now: an invalid configuration must stop the startup, not the first request.
get_api_authorizer()

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Plataforma de inteligência de custos com simulações, anomalias e ranking de desperdício.",
)

configure_middleware(app, settings)

app.include_router(api_router, prefix=settings.api_v1_prefix)


def _serialize_validation_errors(errors: Sequence[Any]) -> list[Any]:
    """Make validation errors JSON-safe.

    Errors raised by model validators carry the original exception in ``ctx``
    (e.g. ``{"error": ValueError(...)}``), which cannot be serialized as-is.
    """
    serialized: list[Any] = []
    for error in errors:
        item = dict(error)
        if isinstance(item.get("ctx"), dict):
            item["ctx"] = {key: str(value) if isinstance(value, Exception) else value for key, value in item["ctx"].items()}
        serialized.append(item)
    return jsonable_encoder(serialized)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    logger = logging.getLogger("app.validation")
    logger.warning("Validation error on %s: %s", request.url.path, exc.errors())
    request_id = getattr(request.state, "request_id", request_id_ctx.get("-"))
    detail = _serialize_validation_errors(exc.errors())
    return JSONResponse(
        status_code=422,
        content=ErrorResponse(detail=detail, request_id=request_id, code="validation_error").model_dump(mode="json"),
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
    request_id = getattr(request.state, "request_id", request_id_ctx.get("-"))
    detail = exc.detail if isinstance(exc.detail, str) else str(exc.detail)
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(detail=detail, request_id=request_id, code="http_error").model_dump(mode="json"),
        headers=exc.headers,
    )


@app.exception_handler(AppError)
async def app_exception_handler(request: Request, exc: AppError) -> JSONResponse:
    logger = logging.getLogger("app.domain")
    logger.warning("Application error on %s: %s", request.url.path, exc.message)
    request_id = getattr(request.state, "request_id", request_id_ctx.get("-"))
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(
            detail=exc.message,
            request_id=request_id,
            code=exc.code,
            details=exc.details or None,
        ).model_dump(mode="json"),
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger = logging.getLogger("app.error")
    logger.exception("Unhandled application error: %s", exc)
    request_id = getattr(request.state, "request_id", request_id_ctx.get("-"))
    return JSONResponse(
        status_code=500,
        content=ErrorResponse(detail="Internal server error", request_id=request_id, code="internal_error").model_dump(mode="json"),
    )


@app.get("/health")
def healthcheck() -> dict[str, str]:
    return {"status": "ok", "version": settings.app_version, "environment": settings.environment}
