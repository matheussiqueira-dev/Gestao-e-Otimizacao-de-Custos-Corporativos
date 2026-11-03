import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DemoBanner } from "@/components/demo-banner";

describe("DemoBanner", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("labels synthetic data and explains the planted anomalies in demo mode", () => {
    vi.stubEnv("COSTINTEL_DATA_SOURCE", "demo");
    const html = renderToStaticMarkup(createElement(DemoBanner));

    expect(html).toContain("Dados sintéticos");
    expect(html).toContain("Operações +18% desde set/2025");
    expect(html).toContain("Viagens de Marketing +75% em nov/2025");
  });

  it("stays hidden when real API data is in use", () => {
    vi.stubEnv("COSTINTEL_DATA_SOURCE", "api");

    expect(renderToStaticMarkup(createElement(DemoBanner))).toBe("");
  });
});
