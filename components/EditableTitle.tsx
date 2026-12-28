"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { renameRequest } from "@/app/actions";

// Título de una tarea en un listado, con un lápiz para cambiarlo ahí mismo.
// Enter o salir del campo guarda; Escape descarta. El enlace se estira sobre
// el contenedor (que debe ser `relative`): así toda la tarjeta sigue llevando
// a la ficha sin meter un botón dentro de un <a>.
export function EditableTitle({
  requestId,
  href,
  title,
  canEdit,
  className = "",
}: {
  requestId: string;
  href: string;
  title: string;
  canEdit: boolean;
  className?: string;
}) {
  const [shown, setShown] = useOptimistic(title);
  const [draft, setDraft] = useState<string | null>(null); // null = no se está editando
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLTextAreaElement>(null);
  const pencil = useRef<HTMLButtonElement>(null);
  const editing = draft !== null;

  // Dentro de una tarjeta arrastrable, seleccionar texto con el mouse la
  // movería: se apaga el arrastre mientras se edita.
  useEffect(() => {
    if (!editing) return;
    input.current?.select();
    const card = input.current?.closest<HTMLElement>('[draggable="true"]');
    card?.setAttribute("draggable", "false");
    return () => card?.setAttribute("draggable", "true");
  }, [editing]);

  function save() {
    if (draft === null) return;
    const next = draft.replace(/\s+/g, " ").trim();
    setDraft(null);
    if (!next || next === title) return;
    setError(null);
    startTransition(async () => {
      setShown(next);
      const res = await renameRequest(requestId, next).catch(() => ({ ok: false }));
      if (!res.ok) {
        setError("No se pudo guardar el título.");
        setDraft(next); // no se pierde lo escrito
      }
    });
  }

  if (editing) {
    return (
      <div className="relative">
        <textarea
          ref={input}
          autoFocus
          rows={2}
          value={draft}
          aria-label="Título de la tarea"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
            e.preventDefault();
            if (e.key === "Enter") save();
            else {
              setDraft(null);
              setError(null);
            }
            // El campo desaparece: el foco vuelve al lápiz.
            requestAnimationFrame(() => pencil.current?.focus());
          }}
          className={`block w-full resize-none rounded-md border border-[#0bdbcf] bg-white px-2 py-1 outline-none [field-sizing:content] ${className}`}
        />
        <span role={error ? "alert" : undefined} className={`text-[11px] ${error ? "text-[#d21f3c]" : "text-[#6b7280]"}`}>
          {error ?? "Enter guarda · Esc cancela"}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-1">
      <Link
        href={href}
        draggable={false}
        className={`min-w-0 [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline ${className}`}
      >
        {shown}
      </Link>
      {canEdit && (
        // relative: queda sobre el enlace estirado.
        <button
          ref={pencil}
          type="button"
          disabled={pending}
          onClick={() => setDraft(title)}
          aria-label={`Cambiar el título de «${shown}»`}
          title="Cambiar título"
          className="relative -my-0.5 shrink-0 rounded p-1 text-[#8a949e] hover:bg-[#e0fbf9] hover:text-[#065f5a] focus-visible:outline-2 focus-visible:outline-[#0bdbcf] disabled:opacity-40"
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M10.8 2.7l2.5 2.5L5.5 13l-3 .5.5-3zM9.2 4.3l2.5 2.5" />
          </svg>
        </button>
      )}
    </div>
  );
}
