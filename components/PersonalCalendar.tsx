"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  confirmScheduleBlockHours,
  createScheduleBlock,
  deleteScheduleBlock,
  myFinishedTasks,
  updateScheduleBlock,
} from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { TaskPicker } from "@/components/TaskPicker";
import { REQUEST_TYPES, PRIORITIES } from "@/lib/constants";
import { clockToMinutes, minutesToClock, minutesToHours } from "@/lib/format";
import { WEEKDAY_LABELS, expectedHours, extraHours, weekdayIndex } from "@/lib/workSchedule";

export type CalendarBlock = {
  id: string;
  start: string; // ISO
  end: string; // ISO
  note: string | null;
  confirmed: boolean;
  request: { key: string; title: string; status: string; color: string };
};

// Reunión de Google Calendar aún no cargada (ver lib/googleCalendar.ts).
export type CalendarGoogleEvent = {
  id: string;
  title: string;
  start: string; // ISO
  end: string; // ISO
};

export type CalendarTask = {
  id: string;
  key: string;
  title: string;
  clientName: string;
  done?: boolean;
};

const START_HOUR = 0;
const END_HOUR = 24;
const PX_PER_MIN = 0.8; // 48px por hora — día completo sin quedar excesivamente largo
const MIN_DURATION_MIN = 15;

const fmtHours = (h: number) => h.toLocaleString("es-CL", { maximumFractionDigits: 2 });
const fmtTime = (d: Date) => d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// Inversa de topOf(): y=0 en la grilla es START_HOUR, no medianoche — hay
// que sumar ese desfase de vuelta, o cualquier clic aterriza 7 horas antes.
function minutesFromTop(dayStart: Date, y: number, snap = 15): Date {
  const raw = y / PX_PER_MIN;
  const snapped = Math.round(raw / snap) * snap;
  const clamped = Math.min(Math.max(snapped, 0), (END_HOUR - START_HOUR) * 60);
  return new Date(dayStart.getTime() + (START_HOUR * 60 + clamped) * 60000);
}

// Calendario (vista día o semana) de bloques de horario — arrastrar en vacío crea, sobre
// un bloque mueve, y del borde inferior redimensiona. Sin librería de drag:
// son pocos px con pointer events nativos, el mismo criterio que el Kanban.
export function PersonalCalendar({
  days: dayKeys,
  hoursByDay,
  workHours,
  blocks,
  googleEvents = [],
  tasks,
  clients,
}: {
  days: string[]; // "YYYY-MM-DD" de cada columna
  hoursByDay: Record<string, number>; // horas registradas (TimeEntry) por día
  workHours: number[]; // jornada esperada lun..dom
  blocks: CalendarBlock[];
  googleEvents?: CalendarGoogleEvent[];
  tasks: CalendarTask[];
  clients: {
    id: string;
    name: string;
    projects: { id: string; name: string }[];
  }[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const days = useMemo(() => dayKeys.map((k) => new Date(`${k}T00:00:00`)), [dayKeys]);

  const [items, setItems] = useState(() =>
    blocks.map((b) => ({
      ...b,
      startD: new Date(b.start),
      endD: new Date(b.end),
    })),
  );
  // Vuelve a sincronizar cuando el servidor trae datos nuevos (router.refresh()
  // tras crear/mover/eliminar un bloque), sin pisar un arrastre en curso.
  useEffect(() => {
    setItems(
      blocks.map((b) => ({
        ...b,
        startD: new Date(b.start),
        endD: new Date(b.end),
      })),
    );
  }, [blocks]);

  const [draft, setDraft] = useState<{
    day: number;
    start: Date;
    end: Date;
  } | null>(null);
  const [panel, setPanel] = useState<
    | { kind: "create"; start: Date; end: Date }
    | { kind: "confirm"; block: (typeof items)[number] }
    | { kind: "google"; event: CalendarGoogleEvent }
    | null
  >(null);
  const [warning, setWarning] = useState<string | null>(null);
  // Horas, posiciones y "hoy" dependen de la zona horaria: el servidor
  // (UTC en Vercel) y el navegador no coinciden, ni en cómo formatea
  // toLocaleTimeString. Se dibujan solo en el navegador, tras montar, para
  // no provocar errores de hidratación.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dragState = useRef<
    | { kind: "create"; day: number; dayStart: Date; originY: number }
    | {
        kind: "move";
        id: string;
        originY: number;
        origStart: Date;
        durationMs: number;
      }
    | { kind: "resize"; id: string; day: number; dayStart: Date; origEnd: Date }
    | null
  >(null);

  const showOverlaps = (overlaps?: { key: string; title: string; start: string; end: string }[]) => {
    if (!overlaps || overlaps.length === 0) return;
    const list = overlaps.map((o) => `${o.key} (${fmtTime(new Date(o.start))}–${fmtTime(new Date(o.end))})`).join(", ");
    setWarning(`Se cruza en horario con: ${list}`);
  };

  function onGridPointerDown(dayIndex: number, dayStart: Date, e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("[data-block]")) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = e.clientY - rect.top;
    dragState.current = { kind: "create", day: dayIndex, dayStart, originY: y };
    const t = minutesFromTop(dayStart, y);
    setDraft({
      day: dayIndex,
      start: t,
      end: new Date(t.getTime() + 30 * 60000),
    });
    (e.target as Element).setPointerCapture(e.pointerId);
  }

  function onBlockPointerDown(block: (typeof items)[number], e: React.PointerEvent) {
    e.stopPropagation();
    dragState.current = {
      kind: "move",
      id: block.id,
      originY: e.clientY,
      origStart: block.startD,
      durationMs: block.endD.getTime() - block.startD.getTime(),
    };
    (e.target as Element).setPointerCapture(e.pointerId);
  }

  function onResizePointerDown(block: (typeof items)[number], dayIndex: number, dayStart: Date, e: React.PointerEvent) {
    e.stopPropagation();
    dragState.current = {
      kind: "resize",
      id: block.id,
      day: dayIndex,
      dayStart,
      origEnd: block.endD,
    };
    (e.target as Element).setPointerCapture(e.pointerId);
  }

  // Rect del área de horas de un día (sin el encabezado) — la única
  // referencia válida para convertir clientY en minutos desde las 07:00.
  function dayGridRect(day: number) {
    return gridRef.current?.querySelector(`[data-daygrid="${day}"]`)?.getBoundingClientRect() ?? null;
  }

  function onPointerMove(e: React.PointerEvent) {
    const st = dragState.current;
    if (!st) return;
    if (st.kind === "create") {
      const rect = dayGridRect(st.day);
      if (!rect) return;
      const y = e.clientY - rect.top;
      const a = minutesFromTop(st.dayStart, Math.min(y, st.originY));
      const b = minutesFromTop(st.dayStart, Math.max(y, st.originY));
      setDraft({
        day: st.day,
        start: a,
        end: b.getTime() > a.getTime() ? b : new Date(a.getTime() + MIN_DURATION_MIN * 60000),
      });
    } else if (st.kind === "move") {
      const deltaMin = (e.clientY - st.originY) / PX_PER_MIN;
      const snapped = Math.round(deltaMin / 15) * 15;
      const newStart = new Date(st.origStart.getTime() + snapped * 60000);
      const newEnd = new Date(newStart.getTime() + st.durationMs);
      setItems((prev) => prev.map((b) => (b.id === st.id ? { ...b, startD: newStart, endD: newEnd } : b)));
    } else if (st.kind === "resize") {
      const rect = dayGridRect(st.day);
      if (!rect) return;
      const y = e.clientY - rect.top;
      const newEnd = minutesFromTop(st.dayStart, y, 15);
      setItems((prev) =>
        prev.map((b) =>
          b.id === st.id && newEnd.getTime() > b.startD.getTime() + MIN_DURATION_MIN * 60000
            ? { ...b, endD: newEnd }
            : b,
        ),
      );
    }
  }

  function onPointerUp() {
    const st = dragState.current;
    dragState.current = null;
    if (!st) return;
    if (st.kind === "create") {
      if (draft) setPanel({ kind: "create", start: draft.start, end: draft.end });
      setDraft(null);
    } else if (st.kind === "move" || st.kind === "resize") {
      const block = items.find((b) => b.id === st.id);
      if (!block) return;
      startTransition(async () => {
        const res = await updateScheduleBlock(st.id, toLocalInput(block.startD), toLocalInput(block.endD));
        if (res.ok) {
          showOverlaps(res.overlaps);
          router.refresh();
        } else {
          router.refresh(); // revierte al estado del servidor si falló
        }
      });
    }
  }

  async function onCreate(formData: FormData) {
    const res = await createScheduleBlock(formData);
    if (res.ok) {
      setPanel(null);
      showOverlaps(res.overlaps);
      router.refresh();
    }
    return res.ok;
  }

  // Editar horario desde el popup: misma acción que arrastrar el bloque.
  async function onReschedule(id: string, start: string, end: string) {
    const res = await updateScheduleBlock(id, start, end);
    if (res.ok) {
      setPanel(null);
      showOverlaps(res.overlaps);
      router.refresh();
    }
    return res.ok;
  }

  async function onDelete(id: string) {
    setPanel(null);
    await deleteScheduleBlock(id);
    router.refresh();
  }

  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);
  const gridHeight = (END_HOUR - START_HOUR) * 60 * PX_PER_MIN;
  const topOf = (d: Date) => ((d.getHours() - START_HOUR) * 60 + d.getMinutes()) * PX_PER_MIN;
  const heightOf = (a: Date, b: Date) => Math.max(((b.getTime() - a.getTime()) / 60000) * PX_PER_MIN, 18);

  // Día completo (00:00-24:00): abre centrado en la hora actual en vez de
  // arrancar desde medianoche cada vez.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = Math.max(topOf(new Date()) - el.clientHeight / 2, 0);
  }, [dayKeys[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  const overlapIds = useMemo(() => {
    const bad = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (items[i].startD < items[j].endD && items[j].startD < items[i].endD) {
          bad.add(items[i].id);
          bad.add(items[j].id);
        }
      }
    }
    return bad;
  }, [items]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {warning && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-[#fda565] bg-[#fdf1e3] px-3 py-2 text-sm text-[#9a5a25]">
          <span>⚠️ {warning}</span>
          <button onClick={() => setWarning(null)} className="shrink-0 text-xs hover:underline">
            Cerrar
          </button>
        </div>
      )}
      <div ref={scrollRef} className="max-h-[75vh] min-h-80 flex-1 overflow-auto rounded-xl border border-[#e4e8ec] bg-white md:max-h-none">
        <div className={`flex ${days.length > 1 ? "min-w-[820px]" : ""}`}>
          <div className="w-14 shrink-0 border-r border-[#f1f3f4]">
            <div className="h-16 border-b border-[#f1f3f4]" />
            {hours.map((h) => (
              <div
                key={h}
                style={{ height: 60 * PX_PER_MIN }}
                className="border-b border-[#f6f7f8] pr-1.5 text-right text-[10px] text-[#9aa5ad]"
              >
                {String(h).padStart(2, "0")}:00
              </div>
            ))}
          </div>
          <div
            ref={gridRef}
            className="grid flex-1"
            style={{
              gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
            }}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
          >
            {days.map((day, i) => {
              const dayStart = new Date(day);
              const dayEnd = new Date(day);
              dayEnd.setDate(dayEnd.getDate() + 1);
              const dayBlocks = items.filter((b) => b.startD >= dayStart && b.startD < dayEnd);
              const dayMeetings = googleEvents
                .map((ev) => ({ ev, startD: new Date(ev.start), endD: new Date(ev.end) }))
                .filter((m) => m.startD >= dayStart && m.startD < dayEnd);
              const isToday = mounted && new Date().toDateString() === day.toDateString();
              const registered = hoursByDay[dayKeys[i]] ?? 0;
              const expected = expectedHours(workHours, dayKeys[i]);
              const extra = extraHours(registered, expected);
              const unregistered = dayBlocks
                .filter((b) => !b.confirmed)
                .reduce((sum, b) => sum + (b.endD.getTime() - b.startD.getTime()) / 3600000, 0);
              return (
                <div key={i} data-col className="border-r border-[#f1f3f4] last:border-r-0">
                  <div
                    className={`flex h-16 flex-col items-center justify-center border-b border-[#f1f3f4] text-xs ${isToday ? "bg-[#e0fbf9] font-semibold text-[#065f5a]" : "text-[#5d6b77]"}`}
                  >
                    <span>
                      {WEEKDAY_LABELS[weekdayIndex(dayKeys[i])]} {day.getDate()}
                    </span>
                    <DayHours registered={registered} expected={expected} extra={extra} unregistered={unregistered} />
                  </div>
                  <div
                    data-daygrid={i}
                    className="relative cursor-crosshair"
                    style={{ height: gridHeight }}
                    onPointerDown={(e) => onGridPointerDown(i, dayStart, e)}
                  >
                    {hours.map((h) => (
                      <div
                        key={h}
                        className="absolute inset-x-0 border-b border-[#f6f7f8]"
                        style={{ top: (h - START_HOUR) * 60 * PX_PER_MIN }}
                      />
                    ))}
                    {isToday && (
                      <div
                        className="absolute inset-x-0 z-10 border-t-2 border-[#fb693b]"
                        style={{ top: topOf(new Date()) }}
                      >
                        <span className="absolute -left-1 -top-[5px] h-2.5 w-2.5 rounded-full bg-[#fb693b]" />
                      </div>
                    )}
                    {draft && draft.day === i && (
                      <div
                        className="absolute inset-x-1 rounded-md border-2 border-dashed border-[#0bdbcf] bg-[#0bdbcf]/10"
                        style={{
                          top: topOf(draft.start),
                          height: heightOf(draft.start, draft.end),
                        }}
                      />
                    )}
                    {/* Reuniones de Google: debajo de los bloques propios, clic = cargarla a una tarea. */}
                    {mounted &&
                      dayMeetings.map(({ ev, startD, endD }) => (
                      <button
                        key={ev.id}
                        type="button"
                        data-block
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => setPanel({ kind: "google", event: ev })}
                        className="absolute inset-x-1 overflow-hidden rounded-md border-2 border-dashed border-[#9aa5ad] bg-[#f4f6f8]/90 px-1.5 py-1 text-left text-[11px] leading-tight text-[#3d4a55] hover:border-[#0bdbcf] hover:bg-[#f0fdfc]"
                        style={{ top: topOf(startD), height: heightOf(startD, endD) }}
                        title={`Reunión de Google Calendar: ${ev.title}\n${fmtTime(startD)}–${fmtTime(endD)}\nClic para cargarla como horas`}
                      >
                        <div className="truncate font-semibold">{ev.title}</div>
                        <div className="text-[10px] opacity-80">
                          {fmtTime(startD)}–{fmtTime(endD)} · Google
                        </div>
                      </button>
                    ))}
                    {mounted &&
                      dayBlocks.map((b) => (
                      <div
                        key={b.id}
                        data-block
                        onPointerDown={(e) => onBlockPointerDown(b, e)}
                        onClick={() => !dragState.current && setPanel({ kind: "confirm", block: b })}
                        className={`group absolute inset-x-1 cursor-grab select-none overflow-hidden rounded-md border px-1.5 py-1 text-[11px] leading-tight text-white active:cursor-grabbing ${b.confirmed ? "opacity-70" : ""}`}
                        style={{
                          top: topOf(b.startD),
                          height: heightOf(b.startD, b.endD),
                          background: b.request.color,
                          borderColor: b.request.color,
                        }}
                        title={`${b.request.key} · ${b.request.title}\n${fmtTime(b.startD)}–${fmtTime(b.endD)}`}
                      >
                        <div className="flex items-center gap-1 font-semibold">
                          {overlapIds.has(b.id) && <span title="Se cruza con otro bloque">⚠️</span>}
                          {b.confirmed && <span title="Ya registrado como horas">✓</span>}
                          <span className="truncate">{b.request.key}</span>
                        </div>
                        <div className="truncate">{b.request.title}</div>
                        <div className="text-[10px] opacity-90">
                          {fmtTime(b.startD)}–{fmtTime(b.endD)}
                        </div>
                        <div
                          onPointerDown={(e) => onResizePointerDown(b, i, dayStart, e)}
                          className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize bg-black/10 opacity-0 group-hover:opacity-100"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="mt-2 text-xs text-[#7f7f7f]">
        Arrastra sobre una columna vacía para crear un bloque, arrastra un bloque para moverlo, y su borde inferior para
        ajustar la duración. Los bloques pueden cruzarse: solo se avisa, no se bloquea.
        {googleEvents.length > 0 && " Las reuniones de Google (borde punteado) se cargan como horas con un clic."}
      </p>

      {panel?.kind === "create" && (
        <BlockFormModal
          start={panel.start}
          end={panel.end}
          tasks={tasks}
          clients={clients}
          onClose={() => setPanel(null)}
          onSubmit={onCreate}
        />
      )}
      {panel?.kind === "google" && (
        <BlockFormModal
          start={new Date(panel.event.start)}
          end={new Date(panel.event.end)}
          googleEvent={panel.event}
          tasks={tasks}
          clients={clients}
          onClose={() => setPanel(null)}
          onSubmit={onCreate}
        />
      )}
      {panel?.kind === "confirm" && (
        <ConfirmBlockModal block={panel.block} onClose={() => setPanel(null)} onDelete={onDelete} onReschedule={onReschedule} />
      )}
    </div>
  );
}

// "9,5/8,5 h" + horas extra si se pasó de la jornada. Se usa también en la
// vista mensual. `unregistered`: bloques que se ven en el calendario pero
// aún no cuentan, porque falta "Registrar horas".
export function DayHours({
  registered,
  expected,
  extra,
  unregistered = 0,
}: {
  registered: number;
  expected: number;
  extra: number;
  unregistered?: number;
}) {
  if (registered === 0 && expected === 0 && unregistered === 0) return null;
  const done = registered >= expected;
  return (
    <span className="text-[10px] leading-tight" title="Horas registradas / jornada del día">
      <span className={done ? "font-semibold text-[#0a7a52]" : "text-[#7f7f7f]"}>
        {fmtHours(registered)}/{fmtHours(expected)} h
      </span>
      {extra > 0 && <span className="block font-semibold text-[#9a5a25]">+{fmtHours(extra)} h extra</span>}
      {unregistered > 0 && (
        <span className="block text-[#9a5a25]" title="Abre cada bloque y usa “Registrar horas” para que cuenten">
          {fmtHours(unregistered)} h sin registrar
        </span>
      )}
    </span>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-brand text-sm font-semibold">{title}</h2>
          <button onClick={onClose} className="text-[#7f7f7f] hover:text-[#081826]">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const inputCls = "w-full rounded-lg border border-[#e4e8ec] px-3 py-2 text-sm outline-none focus:border-[#0bdbcf]";
const labelCls = "mb-1 block text-xs font-semibold text-[#5d6b77]";

// Duración en horas y minutos (en vez de horas decimales).
function DurationFields({
  h,
  m,
  onChange,
}: {
  h: string;
  m: string;
  onChange: (h: string, m: string) => void;
}) {
  const field = (label: string, value: string, min: number, max: number, set: (v: string) => void) => (
    <label className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-[#5d6b77]">
      <input
        type="number"
        inputMode="numeric"
        step={1}
        min={min}
        max={max}
        value={value}
        required={min > 0}
        onChange={(e) => set(e.target.value)}
        aria-label={label}
        className={inputCls}
      />
      {label === "Horas" ? "h" : "min"}
    </label>
  );
  return (
    <div role="group" aria-label="Duración" className="flex gap-3">
      {field("Horas", h, 0, 23, (v) => onChange(v, m))}
      {/* Sin horas, al menos un minuto. Acepta 90 min sin convertirlos. */}
      {field("Minutos", m, Number(h) > 0 ? 0 : 1, 1439, (v) => onChange(h, v))}
    </div>
  );
}

const durationOf = (h: string, m: string) => Number(h) * 60 + Number(m);
const splitDuration = (minutes: number): [string, string] => [String(Math.floor(minutes / 60)), String(minutes % 60)];

// Duración editable que viaja en el form como `hours` decimal.
function HoursField({ minutes }: { minutes: number }) {
  const [[h, m], setDuration] = useState(splitDuration(minutes));
  return (
    <div>
      <div className={labelCls}>Tiempo trabajado</div>
      <DurationFields h={h} m={m} onChange={(nh, nm) => setDuration([nh, nm])} />
      <input type="hidden" name="hours" value={minutesToHours(durationOf(h, m))} />
    </div>
  );
}

function BlockFormModal({
  start,
  end,
  googleEvent,
  tasks,
  clients,
  onClose,
  onSubmit,
}: {
  start: Date;
  end: Date;
  // Si viene, el bloque se crea desde esa reunión y registra horas altiro.
  googleEvent?: CalendarGoogleEvent;
  tasks: CalendarTask[];
  clients: {
    id: string;
    name: string;
    projects: { id: string; name: string }[];
  }[];
  onClose: () => void;
  onSubmit: (formData: FormData) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [clientId, setClientId] = useState("");
  const projects = clients.find((c) => c.id === clientId)?.projects ?? [];
  const durationMin = Math.round((end.getTime() - start.getTime()) / 60000);
  // Las abiertas ya vienen con la página; las finalizadas se suman al abrir.
  const [finished, setFinished] = useState<CalendarTask[] | null>(null);
  useEffect(() => {
    let closed = false;
    myFinishedTasks()
      .then((r) => !closed && setFinished(r))
      .catch(() => !closed && setFinished([]));
    return () => {
      closed = true;
    };
  }, []);
  const allTasks = useMemo(() => [...tasks, ...(finished ?? [])], [tasks, finished]);
  const [error, setError] = useState<string | null>(null);
  // Horario editable a mano, al minuto (arrastrar sigue en tramos de 15 min).
  // Término y duración son dos formas de decir lo mismo: cambiar una ajusta la otra.
  const day = toLocalInput(start).slice(0, 10);
  const [startT, setStartT] = useState(toLocalInput(start).slice(11));
  const [endT, setEndT] = useState(toLocalInput(end).slice(11));
  const [[durH, durM], setDuration] = useState(splitDuration(durationMin));
  // Un bloque que ya pasó casi siempre es trabajo hecho; uno futuro, planificación.
  const [register, setRegister] = useState(end.getTime() <= Date.now());

  function applyDuration(from: string, h: string, m: string) {
    const s = clockToMinutes(from);
    const total = durationOf(h, m);
    if (s === null || !(total > 0)) return;
    // Pasada la medianoche no hay término válido: queda vacío y el form no se envía.
    setEndT(s + total < 24 * 60 ? minutesToClock(s + total) : "");
  }
  function changeStart(v: string) {
    setStartT(v);
    const s = clockToMinutes(v);
    const e = clockToMinutes(endT);
    if (s === null) return;
    if (e !== null && e > s) setDuration(splitDuration(e - s));
    else applyDuration(v, durH, durM);
  }
  function changeEnd(v: string) {
    setEndT(v);
    const s = clockToMinutes(startT);
    const e = clockToMinutes(v);
    if (s !== null && e !== null && e > s) setDuration(splitDuration(e - s));
  }
  const startMin = clockToMinutes(startT);
  const overflows = startMin !== null && startMin + durationOf(durH, durM) >= 24 * 60;

  return (
    <Modal title={googleEvent ? "Cargar reunión de Google" : "Nuevo bloque de horario"} onClose={onClose}>
      <form
        action={async (fd) => {
          setError(null);
          if (!(await onSubmit(fd))) setError("No se pudo guardar. Revisa que el término sea después del inicio.");
        }}
        className="space-y-3"
      >
        <input type="hidden" name="start" value={googleEvent ? toLocalInput(start) : `${day}T${startT}`} />
        <input type="hidden" name="end" value={googleEvent ? toLocalInput(end) : `${day}T${endT}`} />
        {googleEvent && <input type="hidden" name="googleEventId" value={googleEvent.id} />}
        <div className="rounded-lg bg-[#f4f6f8] px-3 py-2 text-sm text-[#5d6b77]">
          {googleEvent && <div className="mb-0.5 font-semibold text-[#081826]">{googleEvent.title}</div>}
          {start.toLocaleDateString("es-CL", {
            weekday: "long",
            day: "2-digit",
            month: "long",
          })}{" "}
          {googleEvent && <> · {fmtTime(start)}–{fmtTime(end)}</>}
        </div>
        {!googleEvent && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Inicio</label>
              <input type="time" value={startT} onChange={(e) => changeStart(e.target.value)} required className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Término</label>
              <input type="time" value={endT} onChange={(e) => changeEnd(e.target.value)} min={startT} required className={inputCls} />
            </div>
            <div className="col-span-2">
              <div className={labelCls}>Duración</div>
              <DurationFields
                h={durH}
                m={durM}
                onChange={(h, m) => {
                  setDuration([h, m]);
                  applyDuration(startT, h, m);
                }}
              />
              {overflows && <p className="mt-1 text-xs text-[#d21f3c]">El bloque no puede pasar al día siguiente.</p>}
            </div>
          </div>
        )}

        <div role="tablist" className="inline-flex gap-1 rounded-lg border border-[#e4e8ec] p-1">
          <button
            type="button"
            onClick={() => setMode("existing")}
            className={`rounded-md px-3 py-1 text-xs font-semibold ${mode === "existing" ? "bg-[#081826] text-white" : "text-[#5d6b77]"}`}
          >
            Tarea existente
          </button>
          <button
            type="button"
            onClick={() => setMode("new")}
            className={`rounded-md px-3 py-1 text-xs font-semibold ${mode === "new" ? "bg-[#081826] text-white" : "text-[#5d6b77]"}`}
          >
            Nueva tarea
          </button>
        </div>
        <input type="hidden" name="mode" value={mode} />

        {mode === "existing" ? (
          <div>
            <label className={labelCls}>Tarea</label>
            <TaskPicker tasks={allTasks} loading={finished === null} />
          </div>
        ) : (
          <>
            <div>
              <label className={labelCls}>Cliente</label>
              <select
                name="clientId"
                required
                className={inputCls}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
              >
                <option value="" disabled>
                  Selecciona…
                </option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {projects.length > 0 && (
              <div>
                <label className={labelCls}>Proyecto / sitio</label>
                <select name="projectId" className={inputCls} defaultValue="">
                  <option value="">General</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className={labelCls}>Título</label>
              <input name="title" required className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Tipo</label>
                <select name="type" defaultValue={REQUEST_TYPES[0]} className={inputCls}>
                  {REQUEST_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Prioridad</label>
                <select name="priority" defaultValue="MEDIA" className={inputCls}>
                  {PRIORITIES.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={labelCls}>Descripción</label>
              <textarea name="description" rows={2} className={inputCls} />
            </div>
          </>
        )}

        {googleEvent ? (
          <>
            <HoursField minutes={durationMin} />
            <div>
              <label className={labelCls}>Nota</label>
              <input name="note" defaultValue={googleEvent.title} className={inputCls} />
            </div>
          </>
        ) : (
          <>
            <div>
              <label className={labelCls}>Nota del bloque (opcional)</label>
              <input name="note" placeholder="Ej. avanzar diseño home" className={inputCls} />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="register"
                checked={register}
                onChange={(e) => setRegister(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Registrar como horas trabajadas
                <span className="block text-xs text-[#5d6b77]">Sin marcar, el bloque queda solo como planificación.</span>
              </span>
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="text-xs text-[#d21f3c]">
            {error}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          <SubmitButton className="rounded-md bg-[#0bdbcf] px-4 py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba]">
            {googleEvent ? "Cargar horas" : register ? "Crear y registrar horas" : "Crear bloque"}
          </SubmitButton>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#e4e8ec] px-4 py-2 text-sm text-[#5d6b77]"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ConfirmBlockModal({
  block,
  onClose,
  onDelete,
  onReschedule,
}: {
  block: {
    id: string;
    startD: Date;
    endD: Date;
    note: string | null;
    confirmed: boolean;
    request: { key: string; title: string; status: string };
  };
  onClose: () => void;
  onDelete: (id: string) => void;
  onReschedule: (id: string, start: string, end: string) => Promise<boolean>;
}) {
  const [pending, startTransition] = useTransition();
  const [timeError, setTimeError] = useState<string | null>(null);
  const hhmm = (d: Date) => toLocalInput(d).slice(11);
  const router = useRouter();
  const durationMin = Math.round((block.endD.getTime() - block.startD.getTime()) / 60000);

  return (
    <Modal title={`${block.request.key} · ${block.request.title}`} onClose={onClose}>
      <div className="mb-3 text-sm text-[#5d6b77]">
        {fmtTime(block.startD)} – {fmtTime(block.endD)} · {fmtHours(minutesToHours(durationMin))} h
        {block.note && <div className="mt-1 italic">&ldquo;{block.note}&rdquo;</div>}
      </div>
      <Link
        href={`/solicitudes/${block.request.key}`}
        className="mb-4 inline-block text-xs text-[#08a89f] hover:underline"
      >
        Ver tarea →
      </Link>

      <form
        action={(fd) =>
          startTransition(async () => {
            const day = toLocalInput(block.startD).slice(0, 10);
            const start = String(fd.get("start"));
            const end = String(fd.get("end"));
            if (!start || !end || end <= start) return setTimeError("El término debe ser después del inicio.");
            setTimeError(null);
            if (!(await onReschedule(block.id, `${day}T${start}`, `${day}T${end}`)))
              setTimeError("No se pudo cambiar el horario.");
          })
        }
        className="mb-4 flex items-end gap-2"
      >
        <div className="flex-1">
          <label className={labelCls}>Inicio</label>
          <input name="start" type="time" defaultValue={hhmm(block.startD)} required className={inputCls} />
        </div>
        <div className="flex-1">
          <label className={labelCls}>Término</label>
          <input name="end" type="time" defaultValue={hhmm(block.endD)} required className={inputCls} />
        </div>
        <button
          disabled={pending}
          className="rounded-md border border-[#e4e8ec] px-3 py-2 text-sm font-semibold hover:bg-[#f3f4f6] disabled:opacity-50"
        >
          Cambiar horario
        </button>
      </form>
      {timeError && <p className="-mt-2 mb-3 text-xs text-[#d21f3c]">{timeError}</p>}

      {block.confirmed ? (
        <p className="rounded-lg bg-[#e3f6ee] px-3 py-2 text-sm text-[#0a7a52]">
          Ya se registró como horas trabajadas.
        </p>
      ) : (
        <form
          action={(fd) =>
            startTransition(async () => {
              const res = await confirmScheduleBlockHours(block.id, fd);
              if (res.ok) {
                onClose();
                router.refresh();
              }
            })
          }
          className="space-y-3 border-t border-[#f1f3f4] pt-3"
        >
          <div className="text-xs font-semibold text-[#5d6b77]">Registrar como horas trabajadas</div>
          <div className="grid grid-cols-2 gap-3">
            <HoursField minutes={durationMin} />
            <div>
              <label className={labelCls}>Fecha</label>
              <input
                name="date"
                type="date"
                defaultValue={`${block.startD.getFullYear()}-${String(block.startD.getMonth() + 1).padStart(2, "0")}-${String(block.startD.getDate()).padStart(2, "0")}`}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Nota</label>
            <input name="note" defaultValue={block.note ?? ""} className={inputCls} />
          </div>
          <button
            disabled={pending}
            className="w-full rounded-md bg-[#0bdbcf] py-2 text-sm font-semibold text-[#081826] hover:bg-[#09c4ba] disabled:opacity-50"
          >
            {pending ? "Guardando…" : "Registrar horas"}
          </button>
        </form>
      )}

      <button
        onClick={() => onDelete(block.id)}
        className="mt-4 w-full rounded-md border border-[#f1c3c9] py-2 text-xs text-[#d21f3c] hover:bg-[#fdeef0]"
      >
        Eliminar bloque
      </button>
    </Modal>
  );
}
