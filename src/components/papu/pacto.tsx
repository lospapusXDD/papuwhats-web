import type { MouseEvent } from "react";
import "./pacto.css";

// La cuenta es la misma de PapusBank, así que se aceptan sus mismos términos.
const BANCO = "https://lospapusxdd.github.io/papubank/";
export const PACTO_FALTA = "Falta tu sello en el Pacto Papu.";

/** Casilla para aceptar los términos al crear la cuenta. Nunca viene marcada. */
export function PactoPapu({ sellado, falta, onChange }: { sellado: boolean; falta: boolean; onChange: (value: boolean) => void }) {
  // Toda la fila sella, menos los enlaces (la casilla y su texto ya responden solos).
  const tocarFila = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target as HTMLElement).closest("a, label, input")) onChange(!sellado);
  };
  return (
    <div className="pacto" data-sellado={sellado} data-falta={falta} onClick={tocarFila}>
      <span className="pacto-hueco">
        <input
          id="pacto-papu"
          type="checkbox"
          checked={sellado}
          aria-describedby="pacto-papu-texto"
          aria-invalid={falta}
          onChange={(event) => onChange(event.target.checked)}
        />
        <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <circle cx="50" cy="50" r="45" fill="none" stroke="var(--color-amber)" strokeWidth="7" strokeDasharray="5.6 4.1" />
          <circle cx="50" cy="50" r="44" fill="var(--color-amber)" />
          <circle cx="50" cy="50" r="36" fill="none" stroke="var(--color-ink)" strokeWidth="1.6" />
          <path
            transform="translate(24.8 23.5) scale(2.1)"
            fill="var(--color-ink)"
            d="M12 2 2 7.2V9h20V7.2L12 2zM4 10.5h2.8v7H4zm4.4 0h2.8v7H8.4zm4.4 0h2.8v7h-2.8zm4.4 0H20v7h-2.8zM2 19h20v2.6H2z"
          />
        </svg>
      </span>
      <div>
        <label htmlFor="pacto-papu">Acepto el Pacto Papu</label>
        <p id="pacto-papu-texto">
          Son los{" "}
          <a href={BANCO + "terminos/"} target="_blank" rel="noopener">
            términos y condiciones
          </a>{" "}
          y la{" "}
          <a href={BANCO + "privacidad/"} target="_blank" rel="noopener">
            política de privacidad
          </a>{" "}
          de PapusBank.
        </p>
      </div>
    </div>
  );
}
