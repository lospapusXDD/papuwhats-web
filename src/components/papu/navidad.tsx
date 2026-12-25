import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NAVIDAD_KEY,
  TREE_URL,
  collectSphere,
  countSpheres,
  isNavidadActive,
  readNavidad,
  setSnow,
  type NavidadState,
} from "@/lib/papu/navidad";
import "./navidad.css";

type Spot = {
  id: "pw1" | "pw2" | "pw3" | "pw4" | "pw5" | "pw6";
  color: "red" | "green" | "gold";
  hint: string;
  /** Devuelve el punto (x, y) donde cuelga la esfera, o null si ese sitio no está en pantalla. */
  at: () => { x: number; y: number } | null;
};

const visible = (el: Element | null | undefined): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none";
};

const byText = (selector: string, text: string) =>
  [...document.querySelectorAll(selector)].find((el) => el.textContent?.trim() === text && visible(el)) as HTMLElement | undefined;

const rect = (el: HTMLElement) => el.getBoundingClientRect();

/** Borde derecho del texto dentro de un bloque (el h1 ocupa todo el ancho). */
const textRight = (el: HTMLElement) => {
  try {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    if (r.width > 0) return r.right;
  } catch {
    /* sin rango */
  }
  return rect(el).right;
};

const SPOTS: Spot[] = [
  {
    id: "pw1",
    color: "red",
    hint: "En la pantalla de entrada",
    at: () => {
      const card = document.querySelector(".card-frame");
      if (!visible(card)) return null;
      const r = rect(card);
      return { x: r.right - 26, y: r.top + 30 };
    },
  },
  {
    id: "pw2",
    color: "gold",
    hint: "Abajo en la pantalla de entrada",
    at: () => {
      const card = document.querySelector(".card-frame");
      if (!visible(card)) return null;
      const r = rect(card);
      return { x: r.left + 26, y: r.bottom - 22 };
    },
  },
  {
    id: "pw3",
    color: "green",
    hint: "Junto al título Chats",
    at: () => {
      const h = byText("p", "Chats");
      if (!h) return null;
      const r = rect(h);
      return { x: r.right + 18, y: r.top + r.height / 2 + 2 };
    },
  },
  {
    id: "pw4",
    color: "red",
    hint: "En la barra de buscar",
    at: () => {
      const input = document.querySelector('input[aria-label="Buscar conversaciones"]');
      const label = input?.closest("label");
      if (!visible(label)) return null;
      const r = rect(label);
      return { x: r.right - 22, y: r.top + r.height / 2 };
    },
  },
  {
    id: "pw5",
    color: "gold",
    hint: "En Novedades",
    at: () => {
      const h = byText("h1", "Novedades");
      if (!h) return null;
      const r = rect(h);
      return { x: textRight(h) + 22, y: r.top + r.height / 2 + 2 };
    },
  },
  {
    id: "pw6",
    color: "green",
    hint: "En Ajustes, junto a Personalizar",
    at: () => {
      const sheet = byText("h2, h1, p, span", "Personalizar");
      const settings = byText("h1", "Ajustes");
      if (settings) {
        const btn = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith("Personalizar") && visible(b));
        if (btn) {
          const r = rect(btn);
          return { x: r.right - 26, y: r.top + 18 };
        }
      }
      if (sheet && !settings) return null;
      return null;
    },
  },
];

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduce;
}

const FLAKES = Array.from({ length: 34 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 9 + ((i * 7) % 11),
  dur: 11 + ((i * 5) % 9),
  delay: -((i * 3.3) % 16),
  dx: ((i % 5) - 2) * 18,
  o: 0.35 + ((i * 13) % 40) / 100,
  ch: i % 4 === 0 ? "❄" : i % 4 === 1 ? "•" : i % 4 === 2 ? "❅" : "·",
}));

export function NavidadPapu() {
  const [active] = useState(() => (typeof window === "undefined" ? false : isNavidadActive()));
  const [state, setState] = useState<NavidadState>(() => (typeof window === "undefined" ? { esferas: [], nieve: true } : readNavidad()));
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem("papu_navidad_aviso_cerrado") === "1";
    } catch {
      return false;
    }
  });
  const [found, setFound] = useState<{ id: string; count: number; again: boolean } | null>(null);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const reduce = useReducedMotion();
  const popTimer = useRef<number | null>(null);

  // Sincroniza con lo que cambie PapusBank u otra pestaña.
  useEffect(() => {
    if (!active) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === NAVIDAD_KEY || e.key === null) setState(readNavidad());
    };
    window.addEventListener("storage", onStorage);
    const t = window.setInterval(() => setState(readNavidad()), 4000);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.clearInterval(t);
    };
  }, [active]);

  // Ubica las esferas siguiendo a sus anclas.
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const next: Record<string, { x: number; y: number }> = {};
      const dialogs = [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].filter(visible).map((d) => d.getBoundingClientRect());
      for (const s of SPOTS) {
        try {
          const p = s.at();
          // Si una ventana (p. ej. Personalizar) tapa ese sitio, la esfera se esconde mientras tanto.
          if (p && dialogs.some((d) => p.x > d.left - 12 && p.x < d.right + 12 && p.y > d.top - 12 && p.y < d.bottom + 12)) continue;
          if (p && p.x > 0 && p.y > 0 && p.x < window.innerWidth && p.y < window.innerHeight) next[s.id] = p;
        } catch {
          /* ancla no disponible */
        }
      }
      setPositions((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    schedule();
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    const t = window.setInterval(schedule, 800);
    return () => {
      mo.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.clearInterval(t);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [active]);

  const pick = useCallback((id: string) => {
    const before = readNavidad();
    const again = before.esferas.includes(id);
    const next = collectSphere(id);
    setState(next);
    setFound({ id, count: countSpheres(next.esferas), again });
    if (popTimer.current) window.clearTimeout(popTimer.current);
    popTimer.current = window.setTimeout(() => setFound(null), 9000);
  }, []);

  const toggleSnow = () => setState(setSnow(!state.nieve));
  const closeBanner = () => {
    setClosed(true);
    try {
      sessionStorage.setItem("papu_navidad_aviso_cerrado", "1");
    } catch {
      /* nada */
    }
  };

  // El aviso tapa la barra de arriba (en celular el título, en PC el botón de nuevo chat y la cabecera del chat):
  // se aparta la app hacia abajo mientras esté abierto, en cualquier tamaño de pantalla.
  const bannerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    const clear = () => {
      root.classList.remove("pnv-shift");
      root.style.removeProperty("--pnv-shift");
    };
    if (!active || closed) {
      clear();
      return clear;
    }
    const fit = () => {
      const el = bannerRef.current;
      if (!el) return clear();
      const bottom = el.getBoundingClientRect().bottom;
      root.style.setProperty("--pnv-shift", Math.round(bottom + 6) + "px");
      root.classList.add("pnv-shift");
    };
    fit();
    const t = window.setInterval(fit, 700);
    window.addEventListener("resize", fit);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("resize", fit);
      clear();
    };
  }, [active, closed]);

  const snowOn = active && state.nieve && !reduce;
  const mine = useMemo(() => state.esferas.filter((e) => e.startsWith("pw")).length, [state.esferas]);

  if (!active) return null;

  return (
    <>
      {snowOn ? (
        <div className="pnv-snow" aria-hidden="true">
          {FLAKES.map((f, i) => (
            <span
              key={i}
              className="pnv-flake"
              style={{
                left: f.left + "%",
                fontSize: f.size,
                animationDuration: f.dur + "s",
                animationDelay: f.delay + "s",
                ["--dx" as string]: f.dx + "px",
                ["--o" as string]: String(f.o),
              }}
            >
              {f.ch}
            </span>
          ))}
        </div>
      ) : null}

      {!closed ? (
        <aside ref={bannerRef} className="pnv-banner" role="region" aria-label="Navidad Papu">
          <span aria-hidden="true" style={{ fontSize: 20 }}>🎄</span>
          <span>
            <span className="pnv-title">¡Feliz <b>Navidad</b>!</span>{" "}
            <span className="pnv-sub">Busca las esferas escondidas · {countSpheres(state.esferas)}/12</span>
          </span>
          <button type="button" className="pnv-btn" onClick={toggleSnow} aria-pressed={state.nieve} title={state.nieve ? "Apagar la nieve" : "Prender la nieve"}>
            <span aria-hidden="true">❄️</span> {state.nieve ? "Nieve: sí" : "Nieve: no"}
          </button>
          <a className="pnv-btn pnv-gold" href={TREE_URL} target="_blank" rel="noopener noreferrer">
            Ver el árbol
          </a>
          <button type="button" className="pnv-x" onClick={closeBanner} aria-label="Cerrar aviso de Navidad">
            ×
          </button>
        </aside>
      ) : (
        <button type="button" className="pnv-mini" onClick={() => { setClosed(false); try { sessionStorage.removeItem("papu_navidad_aviso_cerrado"); } catch {} }} aria-label="Abrir aviso de Navidad" title="Navidad Papu">
          🎄
        </button>
      )}

      {SPOTS.map((s) => {
        const p = positions[s.id];
        if (!p) return null;
        const got = state.esferas.includes(s.id);
        return (
          <button
            key={s.id}
            type="button"
            className={"pnv-sphere" + (got ? " pnv-found" : "")}
            data-c={s.color}
            data-sphere={s.id}
            style={{ left: p.x, top: p.y }}
            onClick={() => pick(s.id)}
            aria-label={got ? "Esfera de Navidad ya encontrada" : "Esfera de Navidad escondida"}
            title="Esfera de Navidad"
          >
            <i />
          </button>
        );
      })}

      {found ? (
        <div className="pnv-pop" role="status" aria-live="polite">
          <div className="pnv-big" aria-hidden="true">🎄</div>
          <h2>Esfera {found.count} de 12</h2>
          <p>
            {found.again ? "Esta ya la tenías. " : "¡La colgaste en el árbol de los Papus! "}
            Llevas {mine} de las 6 de PapusWhats.
          </p>
          <div className="pnv-dots" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} className={i < found.count ? "on" : ""} />
            ))}
          </div>
          <div className="pnv-actions">
            <a className="pnv-btn pnv-gold" href={TREE_URL} target="_blank" rel="noopener noreferrer">
              Ver el árbol
            </a>
            <button type="button" className="pnv-btn" onClick={() => setFound(null)}>
              Seguir buscando
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
