import logging
from collections.abc import Sequence
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.api import api_router
from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.middleware import configure_middleware
from app.core.observability import configure_logging, loggable_path, request_id_ctx
from app.core.security import ApiKeyAuthorizer
from app.schemas.common import ErrorResponse

MAX_VALIDATION_ISSUES = 20


def _serialize_validation_errors(errors: Sequence[Any]) -> list[Any]:
    """First issues of a validation error, JSON-safe and without the received input.

    Echoing ``input`` would multiply the size of a hostile body and repeat its
    content. Errors raised by model validators carry the original exception in
    ``ctx`` (e.g. ``{"error": ValueError(...)}``), so its values become strings.
    """
    return [
        {
            "loc": list(error["loc"]),
            "msg": error["msg"],
            "type": error["type"],
            **({"ctx": {key: str(value) for key, value in error["ctx"].items()}} if isinstance(error.get("ctx"), dict) else {}),
        }
        for error in errors[:MAX_VALIDATION_ISSUES]
    ]


async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    logger = logging.getLogger("app.validation")
    issues = [(".".join(str(part) for part in error["loc"][:2]), error["type"]) for error in exc.errors()[:MAX_VALIDATION_ISSUES]]
    logger.warning("Validation error on %s: %s", loggable_path(request), issues)
    request_id = getattr(request.state, "request_id", request_id_ctx.get("-"))
    detail = _serialize_validation_errors(exc.errors())
    return JSONResponse(
        status_code=422,
        content=ErrorResponse(detail=detail, request_id=request_id, code="validation_error").model_dump(mode="json"),
    )


async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
    request_id = getattr(request.state, "request_id", request_id_ctx.get("-"))
    detail = exc.detail if isinstance(exc.detail, str) else str(exc.detail)
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(detail=detail, request_id=request_id, code="http_error").model_dump(mode="json"),
        headers=exc.headers,
    )


async def app_exception_handler(request: Request, exc: AppError) -> JSONResponse:
    logger = logging.getLogger("app.domain")
    logger.warning("Application error on %s: %s", loggable_path(request), exc.message)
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


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger = logging.getLogger("app.error")
    logger.exception("Unhandled application error: %s", exc)
    request_id = getattr(request.state, "request_id", request_id_ctx.get("-"))
    return JSONResponse(
        status_code=500,
        content=ErrorResponse(detail="Internal server error", request_id=request_id, code="internal_error").model_dump(mode="json"),
    )


def create_app(settings: Settings) -> FastAPI:
    # The API description is a development aid: production serves only the routes.
    docs: dict[str, Any] = {"docs_url": None, "redoc_url": None, "openapi_url": None} if settings.is_production else {}
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Plataforma de inteligência de custos com simulações, anomalias e ranking de desperdício.",
        **docs,
    )
    # Load the API keys now: an invalid configuration must stop the startup, not the first request.
    authorizer = ApiKeyAuthorizer(settings)
    application.state.api_authorizer = authorizer
    configure_middleware(application, settings, authorizer)
    application.include_router(api_router, prefix=settings.api_v1_prefix)

    application.add_exception_handler(RequestValidationError, validation_exception_handler)  # type: ignore[arg-type]
    application.add_exception_handler(HTTPException, http_exception_handler)  # type: ignore[arg-type]
    application.add_exception_handler(AppError, app_exception_handler)  # type: ignore[arg-type]
    application.add_exception_handler(Exception, unhandled_exception_handler)

    @application.get("/health")
    def healthcheck() -> dict[str, str]:
        return {"status": "ok", "version": settings.app_version}

    return application


settings = get_settings()
configure_logging(settings.log_level)
app = create_app(settings)
