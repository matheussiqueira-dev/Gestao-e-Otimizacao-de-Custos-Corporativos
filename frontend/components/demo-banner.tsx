import { resolveDataSource } from "@/lib/server/data-source";

/** Labels the public demo: data is synthetic and served without the backend stack. */
export function DemoBanner() {
  if (resolveDataSource() !== "demo") {
    return null;
  }
  return (
    <aside className="demo-banner" aria-label="Aviso de modo demonstração">
      <strong>Modo demonstração.</strong> Dados sintéticos de jan/2025 a jan/2026, calculados no servidor com as mesmas regras da
      API, sem banco de dados. As duas anomalias foram plantadas para demonstrar a detecção: Operações +18% desde set/2025 e
      Viagens de Marketing +75% em nov/2025.
    </aside>
  );
}
