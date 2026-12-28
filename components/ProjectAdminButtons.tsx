"use client";

import { useTransition } from "react";
import { deleteProject, setProjectActive } from "@/app/actions";

const btnCls = "text-xs font-semibold text-[#6b7280] hover:underline disabled:opacity-50";

// Archivar es el paso reversible; eliminar (solo Admin) pide escribir el
// nombre porque no hay papelera de proyectos.
export function ProjectAdminButtons({
  id,
  name,
  archived,
  canArchive,
  canDelete,
  losses,
}: {
  id: string;
  name: string;
  archived: boolean;
  canArchive: boolean;
  canDelete: boolean;
  losses: string; // qué pasa con lo que cuelga del proyecto, en palabras
}) {
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-4">
      {canArchive && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (
              !archived &&
              !confirm(
                `¿Archivar "${name}"? Sale de los listados y del portal, y sus tareas pendientes quedan Finalizadas (reactivarlo no las reabre).`,
              )
            )
              return;
            start(() => setProjectActive(id, archived));
          }}
          className={`${btnCls} hover:text-[#374151]`}
        >
          {archived ? "Reactivar" : "Archivar"}
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const typed = prompt(
              `Esto elimina "${name}" DEFINITIVAMENTE. ${losses} No se puede deshacer.\n\nEscribe el nombre del proyecto para confirmar:`,
            );
            if (typed === null) return;
            if (typed.trim() !== name.trim()) return alert("El nombre no coincide: el proyecto no se eliminó.");
            start(() => deleteProject(id));
          }}
          className={`${btnCls} hover:text-[#d21f3c]`}
        >
          Eliminar
        </button>
      )}
    </div>
  );
}
