from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app, raise_server_exceptions=False)


def test_business_rule_validation_error_returns_422() -> None:
    response = client.post(
        "/api/v1/simulations/run",
        json={"start_date": "2025-01-01", "end_date": "2025-01-31", "center_cuts": [], "category_cuts": []},
    )

    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "validation_error"
    assert "At least one cut" in body["detail"][0]["msg"]
    assert isinstance(body["detail"][0]["ctx"]["error"], str)


def test_duplicate_scenario_names_return_422() -> None:
    scenario = {"scenario_name": "Plano A", "center_cuts": [{"cost_center_id": 1, "percent_cut": 5}]}
    response = client.post(
        "/api/v1/simulations/compare",
        json={"start_date": "2025-01-01", "end_date": "2025-01-31", "scenarios": [scenario, scenario]},
    )

    assert response.status_code == 422
    assert "duplicate scenario_name" in response.json()["detail"][0]["msg"]
