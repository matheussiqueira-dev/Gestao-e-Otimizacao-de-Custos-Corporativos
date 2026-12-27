import { resolveDataSource } from "@/lib/server/data-source";

/** Labels the public demo: data is synthetic and served without the backend stack. */
export function DemoBanner() {
  if (resolveDataSource() !== "demo") {
    return null;
  }
  return (
    <aside className="demo-banner" aria-label="Aviso de modo demonstração">
      <p>
        <strong>Dados sintéticos</strong> de uma empresa fictícia, de jan/2025 a jan/2026. Dois desvios foram incluídos de propósito:
        Operações +18% desde set/2025 e Viagens de Marketing +75% em nov/2025.
      </p>
    </aside>
  );
}
