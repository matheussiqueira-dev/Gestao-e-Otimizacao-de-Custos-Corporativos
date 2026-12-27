"use client";

import Link from "next/link";

// Plain markup: this file is part of every page, so it stays small.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <h1>Esta página parou de funcionar</h1>
      <p className="lead">Ocorreu um erro ao montar a tela. Os cenários salvos neste navegador não foram afetados.</p>
      <div className="actions" style={{ marginTop: 20 }}>
        <button type="button" className="button button-primary" onClick={reset}>
          Tentar novamente
        </button>
        <Link href="/" className="button">
          Ir para o início
        </Link>
      </div>
    </>
  );
}
