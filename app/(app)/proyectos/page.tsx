import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { projectHref } from "@/lib/projectInsights";
import { getSessionUser } from "@/lib/session";
import { hasAccess, clientScopeWhere } from "@/lib/permissions";
import { getStatuses } from "@/lib/statuses";
import { budgetStatus, daysUntil, projectProgress } from "@/lib/projectBudget";
import { ClientMark } from "@/components/ui";
import { hoursLabel, shortDate } from "@/lib/format";

export const dynamic = "force-dynamic";

const FINISHED_PREVIEW = 5;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const relativeDays = (n: number) =>
  n === 0 ? "hoy" : n > 0 ? `en ${plural(n, "día", "días")}` : `hace ${plural(-n, "día", "días")}`;

type State = "rojo" | "limite" | "curso" | "nuevo" | "garantia" | "finalizado";
const RANK: Record<State, number> = { rojo: 0, limite: 1, curso: 2, nuevo: 3, garantia: 4, finalizado: 5 };

type ProjectCard = {
  id: string;
  name: string;
  href: string;
  client: { id: string; name: string; color: string | null };
  state: State;
  alert: string | null; // qué pasa, en palabras (solo rojo y límite)
  done: number;
  total: number;
  pct: number;
  open: number;
  warrantyEnd: Date | null; // solo mientras corre
  consumed: number;
  estimated: number | null;
  overHours: boolean;
  late: boolean;
  endDate: Date | null;
};

export default async function ProyectosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const byClientView = sp.vista === "cliente";
  const showAllFinished = sp.finalizados === "todos";
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasAccess(user.capabilities, "projects.view")) redirect("/mi-espacio");
  const canCreate = hasAccess(user.capabilities, "projects.manage");
  const canPlan = hasAccess(user.capabilities, "projects.budget");
  const archivedView = canCreate && sp.archivados === "1";

  const [projects, statuses] = await Promise.all([
    prisma.project.findMany({
      where: {
        archivedAt: archivedView ? { not: null } : null,
        client: clientScopeWhere(user.capabilities, "projects.view", user.id),
      },
      include: {
        client: { select: { id: true, name: true, slug: true, color: true } },
        requests: {
          where: { archivedAt: null, deletedAt: null },
          select: { status: true, createdAt: true, timeEntries: { select: { hours: true } } },
        },
      },
      orderBy: [{ client: { name: "asc" } }, { name: "asc" }],
    }),
    getStatuses(),
  ]);
  const finalCodes = new Set(statuses.filter((s) => s.isFinal).map((s) => s.code));

  const term = q.trim().toLowerCase();
  const cards: ProjectCard[] = projects
    .filter((p) => !term || `${p.name} ${p.client.name}`.toLowerCase().includes(term))
    .map((p) => {
      const consumed = p.requests.reduce((a, r) => a + r.timeEntries.reduce((x, t) => x + t.hours, 0), 0);
      const { finished, done, total, pct, open, warranty } = projectProgress({
        completedAt: p.completedAt,
        tasks: p.requests.map((r) => ({ createdAt: r.createdAt, done: finalCodes.has(r.status) })),
      });
      const b = budgetStatus({
        estimatedHours: p.estimatedHours,
        consumedHours: consumed,
        startDate: p.startDate,
        endDate: p.endDate,
        done: finished,
      });
      const state: State = finished
        ? warranty?.active
          ? "garantia"
          : "finalizado"
        : b.redHours > 0 || b.lateDays > 0
          ? "rojo"
          : b.hasHours && b.pctUsed >= 80
            ? "limite"
            : total === 0 && consumed === 0 && !b.hasHours && !p.startDate && !p.endDate
              ? "nuevo"
              : "curso";
      const pending = total - done;
      const alert =
        state === "rojo"
          ? [
              b.redHours > 0 && `${hoursLabel(b.redHours)} sobre lo cubicado`,
              b.lateDays > 0 && `${plural(b.lateDays, "día", "días")} de atraso`,
            ]
              .filter(Boolean)
              .join(" y ")
          : state === "limite"
            ? `${b.remainingHours > 0 ? `Quedan ${hoursLabel(b.remainingHours)}` : "No quedan horas"}${
                pending > 0 ? ` para ${plural(pending, "tarea", "tareas")}` : ""
              }`
            : null;
      return {
        id: p.id,
        name: p.name,
        href: projectHref(p, p.client),
        client: p.client,
        state,
        alert,
        done,
        total,
        pct,
        open,
        warrantyEnd: warranty?.active ? warranty.end : null,
        consumed,
        estimated: b.hasHours ? p.estimatedHours : null,
        overHours: b.redHours > 0,
        late: b.lateDays > 0,
        endDate: p.endDate,
      };
    })
    .sort((a, b) => RANK[a.state] - RANK[b.state]); // estable: conserva cliente y nombre

  const attention = cards.filter((c) => c.alert);
  const running = cards.filter((c) => c.state === "curso" || c.state === "nuevo");
  const inWarranty = cards.filter((c) => c.state === "garantia");
  const finished = cards.filter((c) => c.state === "finalizado");
  const finishedShown = showAllFinished || term ? finished : finished.slice(0, FINISHED_PREVIEW);

  const byClient = new Map<string, ProjectCard[]>();
  for (const c of cards) byClient.set(c.client.id, [...(byClient.get(c.client.id) ?? []), c]);
  const clientGroups = [...byClient.values()].sort((a, b) => a[0].client.name.localeCompare(b[0].client.name, "es"));

  const hrefWith = (extra: Record<string, string>) => {
    const qs = new URLSearchParams({ ...(q && { q }), ...extra }).toString();
    return qs ? `/proyectos?${qs}` : "/proyectos";
  };

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e1e6ea] bg-white px-4 py-3.5 sm:px-7">
        <div className="flex max-w-[1280px] flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="font-brand text-xl font-extrabold leading-6">Proyectos</h1>
            <p className="mt-0.5 flex flex-wrap gap-x-3.5 text-[13px] text-[#56616d]">
              {archivedView ? (
                <span>{plural(cards.length, "archivado", "archivados")}</span>
              ) : (
                <>
                  <span>{plural(attention.length + running.length, "activo", "activos")}</span>
                  {attention.length > 0 && (
                    <span className="font-semibold text-[#b3262e]">
                      {plural(attention.length, "requiere atención", "requieren atención")}
                    </span>
                  )}
                  {inWarranty.length > 0 && <span>{inWarranty.length} en garantía</span>}
                  <span>{plural(finished.length, "finalizado", "finalizados")}</span>
                </>
              )}
            </p>
          </div>
          <nav aria-label="Agrupar proyectos" className="flex rounded-lg bg-[#f4f6f8] p-[3px] text-[13px]">
            <ViewLink href={hrefWith({})} active={!byClientView && !archivedView}>
              Por estado
            </ViewLink>
            <ViewLink href={hrefWith({ vista: "cliente" })} active={byClientView && !archivedView}>
              Por cliente
            </ViewLink>
            {canCreate && (
              <ViewLink href={hrefWith({ archivados: "1" })} active={archivedView}>
                Archivados
              </ViewLink>
            )}
          </nav>
          <form action="/proyectos" className="w-full sm:w-[230px]">
            {byClientView && <input type="hidden" name="vista" value="cliente" />}
            {archivedView && <input type="hidden" name="archivados" value="1" />}
            <input
              key={q}
              type="search"
              name="q"
              defaultValue={q}
              aria-label="Buscar proyecto o cliente"
              placeholder="Buscar proyecto o cliente…"
              className="h-[38px] w-full rounded-lg border border-[#c5ced5] bg-white px-3 text-sm placeholder:text-[#66717c] focus:border-[#1d7068] focus:outline-2 focus:outline-[#64d8ce]"
            />
          </form>
          {canCreate && <NewProjectLink />}
        </div>
      </header>

      <div className="relative flex-1 overflow-y-auto px-4 py-[26px] sm:px-7">
        <div className="max-w-[1280px] space-y-9">
          {cards.length === 0 && (
            <div className="rounded-xl border border-[#e1e6ea] bg-white px-6 py-14 text-center">
              <p className="font-semibold">{term ? "Ningún proyecto coincide con la búsqueda" : archivedView ? "No hay proyectos archivados" : "Aún no hay proyectos"}</p>
              <p className="mt-1 text-sm text-[#56616d]">
                {term ? "Prueba con otro nombre." : archivedView ? "Los que archives desde su ficha quedan acá." : "Crea el primero para llevar su cubicación, etapas y Gantt."}
              </p>
              <div className="mt-4 flex justify-center">
                {term ? (
                  <Link
                    href={archivedView ? "/proyectos?archivados=1" : byClientView ? "/proyectos?vista=cliente" : "/proyectos"}
                    className="text-sm font-semibold text-[#1d7068] hover:underline"
                  >
                    Quitar búsqueda
                  </Link>
                ) : (
                  canCreate && !archivedView && <NewProjectLink />
                )}
              </div>
            </div>
          )}

          {archivedView ? (
            <Section title="Archivados" hint="Entra a la ficha para reactivarlos" items={cards}>
              <MiniGrid items={cards} />
            </Section>
          ) : byClientView ? (
            <div className="grid items-start gap-3.5 grid-cols-[repeat(auto-fill,minmax(min(100%,460px),1fr))]">
              {clientGroups.map((items) => (
                <ClientPanel key={items[0].client.id} items={items} canCreate={canCreate} openFinished={!!term} />
              ))}
            </div>
          ) : (
            <>
              <Section title="Requieren atención" hint="Atrasados, excedidos o con pocas horas" items={attention}>
                <CardGrid items={attention} canPlan={canPlan} />
              </Section>
              <Section title="En marcha" hint="Sin alertas de plazo ni de horas" items={running}>
                <CardGrid items={running} canPlan={canPlan} />
              </Section>
              <Section title="En garantía" hint="Completados, con ajustes de garantía hasta la fecha indicada" items={inWarranty}>
                <CardGrid items={inWarranty} canPlan={canPlan} />
              </Section>
              <Section title="Finalizados" hint={`${finished.length} en total`} items={finished}>
                <MiniGrid items={finishedShown} />
                {finishedShown.length < finished.length && (
                  <Link
                    href={hrefWith({ finalizados: "todos" })}
                    scroll={false}
                    className="mt-3.5 inline-flex h-9 items-center rounded-lg border border-[#c5ced5] bg-white px-4 text-[13px] font-semibold hover:border-[#0c1825]"
                  >
                    Ver los {finished.length} finalizados
                  </Link>
                )}
              </Section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const CARD =
  "flex flex-col overflow-hidden rounded-xl border border-[#e1e6ea] bg-white transition hover:border-[#9fb0bb] hover:shadow-[0_6px_16px_-6px_#0c18252e] motion-reduce:transition-none";

function NewProjectLink() {
  return (
    <Link
      href="/proyectos/nuevo"
      className="flex h-[38px] items-center whitespace-nowrap rounded-lg bg-[#64d8ce] px-3.5 text-sm font-semibold text-[#0c1825] hover:bg-[#7de0d7]"
    >
      + Nuevo proyecto
    </Link>
  );
}

function ViewLink({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`flex h-8 items-center rounded-md px-3.5 ${
        active
          ? "bg-white font-semibold text-[#0c1825] shadow-[0_1px_2px_#0c182526]"
          : "text-[#56616d] hover:text-[#0c1825]"
      }`}
    >
      {children}
    </Link>
  );
}

function Section({ title, hint, items, children }: { title: string; hint: string; items: ProjectCard[]; children: ReactNode }) {
  if (items.length === 0) return null;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-[13px] text-[#56616d]">{hint}</p>
      </div>
      {children}
    </section>
  );
}

function CardGrid({ items, canPlan }: { items: ProjectCard[]; canPlan: boolean }) {
  return (
    <div className="grid gap-3.5 grid-cols-[repeat(auto-fill,minmax(min(100%,256px),1fr))]">
      {items.map((p) => (
        <Card key={p.id} project={p} canPlan={canPlan} />
      ))}
    </div>
  );
}

// Tarjeta breve: proyectos finalizados y archivados.
function MiniGrid({ items }: { items: ProjectCard[] }) {
  return (
    <div className="grid gap-3.5 grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))]">
      {items.map((p) => (
        <Link key={p.id} href={p.href} className={`${CARD} p-3.5`}>
          <Who project={p} soft />
          <p className="mt-2.5 text-[13px] text-[#56616d]">
            <span className="font-semibold text-[#0c1825]">{plural(p.total, "tarea", "tareas")}</span> en{" "}
            {hoursLabel(p.consumed)}
          </p>
        </Link>
      ))}
    </div>
  );
}

function Who({ project: p, soft }: { project: ProjectCard; soft?: boolean }) {
  return (
    <div className="flex min-h-10 items-center gap-2.5">
      <ClientMark name={p.client.name} color={p.client.color} soft={soft} />
      <div className="min-w-0">
        <h3 className={`font-semibold leading-5 [overflow-wrap:anywhere] ${soft ? "text-sm" : "text-[15px]"}`}>{p.name}</h3>
        <p className="text-xs text-[#56616d]">{p.client.name}</p>
      </div>
    </div>
  );
}

function Card({ project: p, canPlan }: { project: ProjectCard; canPlan: boolean }) {
  return (
    <Link href={p.href} className={CARD}>
      <div className="flex flex-1 flex-col p-4">
        <Who project={p} />
        {p.state === "nuevo" ? (
          <>
            <p className="my-4 text-[13px] text-[#56616d]">Aún no tiene tareas, fechas ni horas cubicadas.</p>
            {canPlan && (
              <span className="mt-auto flex h-8 items-center justify-center rounded-[7px] border border-black text-[12.5px] font-semibold">
                Armar el plan
              </span>
            )}
          </>
        ) : (
          <>
            <p className="mt-[18px] flex items-baseline gap-2">
              <span className="text-[32px] font-semibold leading-8 tracking-[-0.8px]">{p.pct}%</span>
              <span className="text-[13px] text-[#56616d]">
                {p.warrantyEnd ? "completado" : p.total > 0 ? `${p.done} de ${plural(p.total, "tarea", "tareas")}` : "sin tareas aún"}
              </span>
            </p>
            <div aria-hidden="true" className="mt-2.5 h-1.5 overflow-hidden rounded-[3px] bg-[#e9edf0]">
              <div className="h-full rounded-[3px] bg-[#64d8ce]" style={{ width: `${p.pct}%` }} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <Fact
                label="Horas usadas"
                value={hoursLabel(p.consumed)}
                hint={p.estimated != null ? `de ${hoursLabel(p.estimated)}` : "sin cubicar"}
                bad={p.overHours}
              />
              {p.warrantyEnd ? (
                <Fact
                  label="Garantía hasta"
                  value={shortDate(p.warrantyEnd)}
                  hint={relativeDays(daysUntil(p.warrantyEnd))}
                  bad={false}
                />
              ) : (
                <Fact
                  label="Entrega"
                  value={p.endDate ? shortDate(p.endDate) : "Sin fecha"}
                  hint={p.endDate ? relativeDays(daysUntil(p.endDate)) : undefined}
                  bad={p.late}
                />
              )}
            </dl>
          </>
        )}
      </div>
      {p.alert && (
        <p
          className={`flex items-center gap-2 px-4 py-2.5 text-[13px] font-semibold ${
            p.state === "rojo" ? "bg-[#fbeaea] text-[#b3262e]" : "bg-[#fdf0dc] text-[#8a5200]"
          }`}
        >
          <AlertIcon />
          {p.alert}
        </p>
      )}
      {p.warrantyEnd && (
        <p className="bg-[#efe9ff] px-4 py-2.5 text-[13px] font-semibold text-[#5b3fd0]">
          + Garantía{p.open > 0 && `: ${plural(p.open, "tarea abierta", "tareas abiertas")}`}
        </p>
      )}
    </Link>
  );
}

function Fact({ label, value, hint, bad }: { label: string; value: string; hint?: string; bad: boolean }) {
  return (
    <div>
      <dt className="text-xs text-[#56616d]">{label}</dt>
      <dd className="mt-px text-sm">
        <span className={`font-semibold ${bad ? "text-[#b3262e]" : ""}`}>{value}</span>
        {hint && <span className="block text-xs text-[#56616d]">{hint}</span>}
      </dd>
    </div>
  );
}

function AlertIcon() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      className="shrink-0"
    >
      <circle cx="8" cy="8" r="6.3" />
      <path d="M8 4.8v3.8M8 11v.1" />
    </svg>
  );
}

const TAGS: Record<State, string> = {
  rojo: "bg-[#fbeaea] text-[#b3262e]",
  limite: "bg-[#fdf0dc] text-[#8a5200]",
  curso: "bg-[#e3f6f4] text-[#1d7068]",
  nuevo: "bg-[#eef1f4] text-[#56616d]",
  garantia: "bg-[#efe9ff] text-[#5b3fd0]",
  finalizado: "",
};

function ClientPanel({ items, canCreate, openFinished }: { items: ProjectCard[]; canCreate: boolean; openFinished: boolean }) {
  const { client } = items[0];
  const listed = items.filter((p) => p.state !== "finalizado");
  const activeCount = listed.filter((p) => p.state !== "garantia").length;
  const finished = items.filter((p) => p.state === "finalizado");
  const hours = (list: ProjectCard[]) => hoursLabel(list.reduce((a, p) => a + p.consumed, 0));
  return (
    <section className="overflow-hidden rounded-xl border border-[#e1e6ea] bg-white">
      <div className="flex items-center gap-3 p-4">
        <ClientMark name={client.name} color={client.color} />
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-5 [overflow-wrap:anywhere]">{client.name}</h2>
          <p className="text-[13px] text-[#56616d]">
            {plural(activeCount, "activo", "activos")}, {hours(items)} en total
          </p>
        </div>
        {canCreate && (
          <Link
            href={`/proyectos/nuevo?cliente=${client.id}`}
            aria-label={`Nuevo proyecto de ${client.name}`}
            className="ml-auto flex h-8 shrink-0 items-center rounded-[7px] border border-black px-3 text-[12.5px] font-semibold hover:bg-[#f4f6f8]"
          >
            + Proyecto
          </Link>
        )}
      </div>

      {listed.map((p) => (
        <Link
          key={p.id}
          href={p.href}
          className="grid grid-cols-[52px_1fr] items-center gap-x-3 gap-y-2 border-t border-[#e1e6ea] px-4 py-3 hover:bg-[#f8fafb] sm:grid-cols-[52px_1fr_auto]"
        >
          <span className="text-xl font-semibold tracking-[-0.4px]">{p.total > 0 || p.warrantyEnd ? `${p.pct}%` : "–"}</span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{p.name}</span>
            <span className="block text-xs text-[#56616d]">
              {p.state === "nuevo"
                ? "Sin tareas aún"
                : `${hoursLabel(p.consumed)}${p.estimated != null ? ` de ${hoursLabel(p.estimated)}` : ""}, ${
                    p.endDate ? `entrega ${shortDate(p.endDate)}` : "sin fecha"
                  }`}
            </span>
          </span>
          <span
            className={`col-start-2 justify-self-start rounded-md px-2 py-0.5 text-xs font-semibold sm:col-start-3 sm:max-w-[190px] ${TAGS[p.state]}`}
          >
            {p.warrantyEnd
              ? `Garantía hasta ${shortDate(p.warrantyEnd)}`
              : (p.alert ?? (p.state === "nuevo" ? "Por comenzar" : "En curso"))}
          </span>
        </Link>
      ))}

      {finished.length > 0 && (
        <details key={String(openFinished)} open={openFinished} className="border-t border-[#e1e6ea]">
          <summary className="cursor-pointer px-4 py-2.5 text-[13px] text-[#56616d] hover:bg-[#f8fafb]">
            <span className="font-semibold text-[#0c1825]">{plural(finished.length, "finalizado", "finalizados")}</span> en{" "}
            {hours(finished)}
          </summary>
          <ul className="pb-2">
            {finished.map((p) => (
              <li key={p.id}>
                <Link href={p.href} className="flex justify-between gap-3 px-4 py-1.5 text-[13px] hover:bg-[#f8fafb]">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
                  <span className="shrink-0 text-[#56616d]">
                    {plural(p.total, "tarea", "tareas")}, {hoursLabel(p.consumed)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
