"""Hostile or malformed input must be answered with 4xx, never with a 500 or an oversized body."""

import logging

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.middleware import MAX_BODY_BYTES, configure_middleware
from app.core.security import ApiKeyAuthorizer
from app.main import app, create_app

client = TestClient(app, raise_server_exceptions=False)
PERIOD = {"start_date": "2025-01-01", "end_date": "2025-06-30"}


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("/waste/ranking", {"end_date": "0001-01-01"}),
        ("/anomalies/detect", {"end_date": "1999-12-31"}),
        ("/opportunities/quick-wins", {"end_date": "2100-01-01"}),
        ("/forecast/closing", {"as_of": "9999-12-31"}),
        ("/forecast/closing", {"as_of": "0001-01-01"}),
        ("/budgets/variance", {"start_date": "0001-01-01", "end_date": "9999-12-31"}),
        ("/budgets/variance/drivers", {"start_date": "0001-01-01", "end_date": "9999-12-31"}),
        ("/costs/overview", {"start_date": "0001-01-01", "end_date": "2025-01-31"}),
        ("/costs/aggregate", {"start_date": "2025-01-01", "end_date": "9999-12-31"}),
        ("/costs/overview", {**PERIOD, "cost_center_ids": 0}),
        ("/costs/overview", {**PERIOD, "project_ids": 2**31}),
        ("/forecast/closing", {"category_ids": 10**23}),
        ("/opportunities/quick-wins", {"minimum_total": "inf"}),
        ("/opportunities/quick-wins", {"minimum_total": 1e13}),
    ],
)
def test_out_of_range_query_values_are_rejected(path: str, params: dict[str, object]) -> None:
    response = client.get(f"/api/v1{path}", params=params)

    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


@pytest.mark.parametrize(
    ("path", "fields"),
    [
        ("/simulations/goal-seek", '"start_date":"0001-01-01","target_savings":10'),
        ("/simulations/goal-seek", '"start_date":"2025-01-01","target_savings":1e999'),
        ("/simulations/run", '"start_date":"2025-01-01","center_cuts":[{"cost_center_id":1,"absolute_cut":1e999}]'),
        ("/simulations/run", '"start_date":"2025-01-01","center_cuts":[{"cost_center_id":99999999999,"percent_cut":1}]'),
        (
            "/simulations/compare",
            '"start_date":"2025-01-01","scenarios":[{"scenario_name":"\\ud800abc","center_cuts":[{"cost_center_id":1,"percent_cut":1}]},'
            '{"scenario_name":"Plano B","center_cuts":[{"cost_center_id":1,"percent_cut":2}]}]',
        ),
    ],
)
def test_out_of_range_body_values_are_rejected(path: str, fields: str) -> None:
    body = f'{{"end_date":"2025-06-30",{fields}}}'
    response = client.post(f"/api/v1{path}", content=body, headers={"Content-Type": "application/json"})

    assert response.status_code == 422


def test_cut_lists_are_bounded() -> None:
    cuts = [{"cost_center_id": index, "percent_cut": 1} for index in range(1, 202)]
    scenario = {"scenario_name": "Plano A", "center_cuts": cuts}

    run = client.post("/api/v1/simulations/run", json={**PERIOD, "center_cuts": cuts})
    compare = client.post("/api/v1/simulations/compare", json={**PERIOD, "scenarios": [scenario, {**scenario, "scenario_name": "Plano B"}]})

    assert run.status_code == 422
    assert compare.status_code == 422


def test_validation_errors_do_not_amplify_or_echo_the_input() -> None:
    body = {**PERIOD, "center_cuts": [{"cost_center_id": "segredo-do-cliente", "percent_cut": -1}] * 200}

    response = client.post("/api/v1/simulations/run", json=body)

    assert response.status_code == 422
    assert len(response.json()["detail"]) == 20
    assert "segredo-do-cliente" not in response.text


def test_validation_log_has_no_user_input(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.WARNING, logger="app.validation"):
        client.get("/api/v1/costs/overview", params={**PERIOD, "cost_center_ids": "segredo-do-cliente"})

    assert "int_parsing" in caplog.text
    assert "segredo-do-cliente" not in caplog.text


def test_oversized_bodies_are_rejected_with_and_without_content_length() -> None:
    declared = client.post("/api/v1/simulations/run", content=b"x" * (MAX_BODY_BYTES + 1))
    chunked = client.post("/api/v1/simulations/run", content=iter([b"x" * 1024] * 70))

    assert declared.status_code == 413
    assert chunked.status_code == 413


@pytest.mark.parametrize("hostile", ["A" * 129, "id com espaco", "id\tquebra", '"><script>'])
def test_invalid_request_ids_are_replaced(hostile: str) -> None:
    response = client.get("/health", headers={"X-Request-ID": hostile})

    assert response.headers["x-request-id"] != hostile
    assert len(response.headers["x-request-id"]) == 36


def test_request_path_cannot_forge_log_lines(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.INFO, logger="app.request"):
        client.get("/api/v1/nada%0a2026-01-01 INFO linha forjada")

    assert all("\n" not in record.getMessage() for record in caplog.records if record.name == "app.request")


def test_non_ascii_api_key_is_unauthorized_instead_of_failing() -> None:
    settings = Settings(_env_file=None, auth_enabled=True, api_key_value="chave-forte")
    secured = create_app(settings)
    secured_client = TestClient(secured, raise_server_exceptions=False)

    response = secured_client.get("/api/v1/costs/date-range", headers={"X-API-Key": "chave-é".encode()})

    assert response.status_code == 401


def test_production_hides_docs_and_environment() -> None:
    settings = Settings(
        _env_file=None,
        environment="production",
        auth_enabled=True,
        api_key_value="chave-forte",
        database_url="postgresql+psycopg://app:senha-forte@db/costintel",
    )
    production = TestClient(create_app(settings))

    assert production.get("/docs").status_code == 404
    assert production.get("/redoc").status_code == 404
    assert production.get("/openapi.json").status_code == 404
    assert "environment" not in production.get("/health").json()


def _limited_client(**overrides: object) -> TestClient:
    values: dict[str, object] = {
        "auth_enabled": True,
        "api_key_value": "chave-do-bff",
        "rate_limit_requests": 1,
        "rate_limit_gateway_requests": 3,
    }
    values.update(overrides)
    settings = Settings(_env_file=None, **values)  # type: ignore[arg-type]
    limited = FastAPI()
    configure_middleware(limited, settings, ApiKeyAuthorizer(settings))

    @limited.get("/ping")
    def ping() -> dict[str, str]:
        return {"status": "ok"}

    return TestClient(limited)


CLIENT_A, CLIENT_B, CLIENT_C, CLIENT_D = ("a" * 32, "b" * 32, "c" * 32, "d" * 32)


def test_gateway_clients_have_separate_limits() -> None:
    limited = _limited_client()
    key = {"X-API-Key": "chave-do-bff"}

    assert limited.get("/ping", headers={**key, "X-Client-ID": CLIENT_A}).status_code == 200
    assert limited.get("/ping", headers={**key, "X-Client-ID": CLIENT_B}).status_code == 200
    assert limited.get("/ping", headers={**key, "X-Client-ID": CLIENT_A}).status_code == 429


def test_denied_requests_do_not_use_up_the_gateway_ceiling() -> None:
    limited = _limited_client()
    key = {"X-API-Key": "chave-do-bff"}
    for _ in range(10):
        limited.get("/ping", headers={**key, "X-Client-ID": CLIENT_A})

    assert limited.get("/ping", headers={**key, "X-Client-ID": CLIENT_B}).status_code == 200


def test_gateway_has_an_overall_ceiling() -> None:
    limited = _limited_client()
    key = {"X-API-Key": "chave-do-bff"}

    statuses = [limited.get("/ping", headers={**key, "X-Client-ID": item}).status_code for item in (CLIENT_A, CLIENT_B, CLIENT_C, CLIENT_D)]

    assert statuses == [200, 200, 200, 429]


@pytest.mark.parametrize("headers", [{}, {"X-API-Key": "errada"}])
def test_client_id_is_ignored_without_a_valid_key(headers: dict[str, str]) -> None:
    limited = _limited_client()

    assert limited.get("/ping", headers={**headers, "X-Client-ID": CLIENT_A}).status_code == 200
    assert limited.get("/ping", headers={**headers, "X-Client-ID": CLIENT_B}).status_code == 429


def test_client_id_is_ignored_when_auth_is_disabled() -> None:
    limited = _limited_client(auth_enabled=False)

    assert limited.get("/ping", headers={"X-Client-ID": CLIENT_A}).status_code == 200
    assert limited.get("/ping", headers={"X-Client-ID": CLIENT_B}).status_code == 429
