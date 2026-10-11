import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api import api_router
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.middleware import configure_middleware
from app.core.observability import configure_logging, request_id_ctx
from app.schemas.common import ErrorResponse

settings = get_settings()
configure_logging(settings.log_level)

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Plataforma de inteligência de custos com simulações, anomalias e ranking de desperdício.",
)

configure_middleware(app, settings)

app.include_router(api_router, prefix=settings.api_v1_prefix)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    logger = logging.getLogger("app.validation")
    logger.warning("Validation error on %s: %s", request.url.path, exc.errors())
    request_id = getattr(request.state, "request_id", request_id_ctx.get("-"))
    return JSONResponse(
        status_code=422,
        content=ErrorResponse(detail=exc.errors(), request_id=request_id, code="validation_error").model_dump(mode="json"),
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
