import logging
import re
import time
from contextvars import ContextVar
from uuid import uuid4

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.schemas.common import ErrorResponse

request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")

_REQUEST_ID = re.compile(r"[A-Za-z0-9._-]{1,128}")


def resolve_request_id(received: str | None) -> str:
    """Keeps a well-formed caller id (it goes to logs and headers); otherwise creates one."""
    return received if received and _REQUEST_ID.fullmatch(received) else str(uuid4())


def loggable_path(request: Request) -> str:
    """Path with control characters escaped: %0A in the URL must not start a new log line."""
    return request.url.path.encode("unicode_escape").decode("ascii")


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_ctx.get("-")
        return True


def configure_logging(log_level: str) -> None:
    root_logger = logging.getLogger()
    if root_logger.handlers:
        for handler in root_logger.handlers:
            handler.addFilter(RequestIdFilter())
        root_logger.setLevel(log_level)
        return

    logging.basicConfig(
        level=log_level,
        format="%(asctime)s %(levelname)s [req:%(request_id)s] %(name)s - %(message)s",
    )
    for handler in logging.getLogger().handlers:
        handler.addFilter(RequestIdFilter())


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):  # type: ignore[no-untyped-def]
        request_id = resolve_request_id(request.headers.get("X-Request-ID"))
        request.state.request_id = request_id
        token = request_id_ctx.set(request_id)
        start_time = time.perf_counter()

        try:
            response = await call_next(request)
        except Exception:
            # Answer here rather than letting the error reach Starlette's
            # ServerErrorMiddleware: that one sits outside CORSMiddleware, so its
            # 500 would lack CORS headers and the browser would hide the real error.
            logging.getLogger("app.error").exception("Unhandled error processing %s %s", request.method, loggable_path(request))
            response = JSONResponse(
                status_code=500,
                content=ErrorResponse(
                    detail="Internal server error",
                    request_id=request_id,
                    code="internal_error",
                ).model_dump(mode="json"),
            )

        elapsed_ms = round((time.perf_counter() - start_time) * 1000, 2)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none';"

        logger = logging.getLogger("app.request")
        if elapsed_ms > 1200:
            logger.warning("%s %s -> %s (%sms)", request.method, loggable_path(request), response.status_code, elapsed_ms)
        else:
            logger.info("%s %s -> %s (%sms)", request.method, loggable_path(request), response.status_code, elapsed_ms)
        request_id_ctx.reset(token)
        return response
