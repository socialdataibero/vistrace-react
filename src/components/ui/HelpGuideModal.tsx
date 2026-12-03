"use client";

import Modal from "./Modal";

interface Props {
  onClose: () => void;
  onOpenShortcuts: () => void;
}

const STEPS = [
  { title: "Carga datos", text: "En el panel «Datos» sube un CSV, JSON, GeoJSON o Parquet, o usa los datos de ejemplo. Si llegaste desde Ibero Data, tu archivo ya está cargado." },
  { title: "Agrega nodos", text: "Cada botón de la barra inferior agrega un paso: Fuente lee una tabla, Agrupar y resumir calcula totales, Crear gráfica dibuja los datos." },
  { title: "Conéctalos", text: "Arrastra desde el punto de salida de un nodo (derecha) hasta la entrada de otro (izquierda). El resultado se actualiza solo." },
  { title: "Revisa el resultado", text: "Usa «Ver tabla» para ver las filas o «Crear gráfica» para visualizarlas. Si un nodo muestra un aviso, su texto dice qué falta." },
  { title: "Guarda", text: "El lienzo se guarda solo en tu cuenta. «Guardar versión» (menú ☰) crea un punto al que puedes volver. Si vienes de Ibero Data, «Guardar en Ibero Data» publica la página como análisis del conjunto de datos." },
];

const TERMS = [
  { term: "Lienzo", text: "Tu espacio de trabajo. En Ibero Data, una página del lienzo guardada se llama «análisis»." },
  { term: "Nodo", text: "Un paso del análisis: leer, filtrar, agrupar, unir, graficar." },
  { term: "Página", text: "Un lienzo puede tener varias páginas; cada una es un análisis independiente." },
];

/** First-use guide reachable from the toolbar and the canvas menu (SDI-139 usability: "Ayuda y documentación"). */
export default function HelpGuideModal({ onClose, onOpenShortcuts }: Props) {
  return (
    <Modal title="Guía rápida de vistrace" onClose={onClose} width="w-[520px]">
      <div className="space-y-5 p-4 text-sm text-gray-700">
        <ol className="space-y-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-teal-700 text-xs font-semibold text-white" aria-hidden="true">
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold text-gray-900">{step.title}</h3>
                <p className="text-[13px] leading-relaxed">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase text-gray-500">Palabras que verás</h3>
          <dl className="space-y-1.5 text-[13px]">
            {TERMS.map((item) => (
              <div key={item.term}>
                <dt className="inline font-semibold text-gray-900">{item.term}: </dt>
                <dd className="inline">{item.text}</dd>
              </div>
            ))}
          </dl>
        </section>
        <button
          onClick={onOpenShortcuts}
          className="text-[13px] font-semibold text-teal-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-gray-900"
        >
          Ver atajos de teclado
        </button>
      </div>
    </Modal>
  );
}
