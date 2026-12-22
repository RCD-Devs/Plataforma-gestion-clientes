import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { clientParam } from "@/lib/requestFilters";
import { getSessionUser } from "@/lib/session";
import { isManager, clientVisibilityWhere } from "@/lib/authz";
import { withSlug } from "@/lib/slug";
import { ClientMark } from "@/components/ui";
import { hoursLabel } from "@/lib/format";
import { getHoursSummaries } from "@/lib/hoursLedger";
import { getStatuses } from "@/lib/statuses";

export const dynamic = "force-dynamic";

// Un cliente puede estar en ambos: con bolsa de horas y con proyectos activos.
const TIPOS = [
  { value: "", label: "Todos" },
  { value: "mantencion", label: "Mantención" },
  { value: "proyectos", label: "Proyectos" },
];

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; tipo?: string | string[] }>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const tipo = TIPOS.find((t) => t.value === sp.tipo)?.value ?? "";
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!isManager(user)) redirect("/mi-espacio");

  const clients = await prisma.client.findMany({
    where: clientVisibilityWhere(user),
    include: {
      requests: { where: { deletedAt: null }, select: { id: true, status: true } },
      _count: { select: { projects: { where: { archivedAt: null } } } },
    },
    orderBy: { name: "asc" },
  });
  const [summaries, statuses] = await Promise.all([getHoursSummaries(clients), getStatuses()]);
  const finalCodes = new Set(statuses.filter((s) => s.isFinal).map((s) => s.code));

  const term = q.trim().toLowerCase();
  const cards: ClientCard[] = clients
    .filter((c) => !term || `${c.name} ${c.code ?? ""}`.toLowerCase().includes(term))
    .filter((c) => (tipo === "mantencion" ? c.contractedHours > 0 : tipo === "proyectos" ? c._count.projects > 0 : true))
    .map((c) => {
      const ledger = summaries.get(c.id)!;
      const param = clientParam(c);
      return {
        id: c.id,
        name: c.name,
        code: c.code,
        color: c.color,
        href: `/clientes/${c.slug ?? withSlug(c.id, c.name)}`,
        tasksHref: `/tablero?cliente=${param}`,
        contracted: c.contractedHours,
        cycleMonths: c.cycleMonths,
        available: ledger.available,
        extra: ledger.currentExtra,
        total: c.requests.length,
        open: c.requests.filter((r) => !finalCodes.has(r.status)).length,
      };
    });
  const withBag = cards.filter((c) => c.contracted > 0);
  const withoutBag = cards.filter((c) => c.contracted <= 0);
  const withExtra = withBag.filter((c) => c.extra > 0).length;
  const openTotal = cards.reduce((a, c) => a + c.open, 0);

  const tipoHref = (value: string) => {
    const params = new URLSearchParams();
    if (value) params.set("tipo", value);
    if (q) params.set("q", q);
    const qs = params.toString();
    return qs ? `/clientes?${qs}` : "/clientes";
  };

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e1e6ea] bg-white px-4 py-3.5 sm:px-7">
        <div className="flex max-w-[1280px] flex-wrap items-center gap-x-[18px] gap-y-3">
          <div className="mr-auto">
            <h1 className="font-brand text-xl font-extrabold leading-6">Clientes</h1>
            <p className="mt-0.5 flex flex-wrap gap-x-3.5 text-[13px] text-[#56616d]">
              <span>
                {cards.length} {cards.length === 1 ? "cliente" : "clientes"}
              </span>
              {withExtra > 0 && <span className="font-semibold text-[#b3262e]">{withExtra} con horas extra</span>}
              <span>
                {openTotal} {openTotal === 1 ? "solicitud abierta" : "solicitudes abiertas"}
              </span>
            </p>
          </div>
          <nav aria-label="Filtrar clientes" className="flex rounded-lg bg-[#f4f6f8] p-[3px] text-[13px]">
            {TIPOS.map((t) => (
              <Link
                key={t.value}
                href={tipoHref(t.value)}
                aria-current={tipo === t.value ? "true" : undefined}
                className={`flex h-8 items-center rounded-md px-3 ${
                  tipo === t.value
                    ? "bg-white font-semibold text-[#0c1825] shadow-[0_1px_2px_#0c182526]"
                    : "text-[#56616d] hover:text-[#0c1825]"
                }`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
          <form action="/clientes" className="w-full sm:w-[230px]">
            {tipo && <input type="hidden" name="tipo" value={tipo} />}
            <input
              key={q}
              type="search"
              name="q"
              defaultValue={q}
              aria-label="Buscar cliente"
              placeholder="Buscar cliente…"
              className="h-[38px] w-full rounded-lg border border-[#c5ced5] bg-white px-3 text-sm placeholder:text-[#66717c] focus:border-[#1d7068] focus:outline-2 focus:outline-[#64d8ce]"
            />
          </form>
        </div>
      </header>

      <div className="relative flex-1 overflow-y-auto px-4 py-[26px] sm:px-7">
        <div className="max-w-[1280px] space-y-9">
          {cards.length === 0 && (
            <div className="rounded-xl border border-[#e1e6ea] bg-white px-6 py-14 text-center">
              <p className="font-semibold">{term || tipo ? "Ningún cliente coincide" : "Aún no hay clientes"}</p>
              {(term || tipo) && (
                <Link href="/clientes" className="mt-2 inline-block text-sm font-semibold text-[#1d7068] hover:underline">
                  Quitar filtros
                </Link>
              )}
            </div>
          )}

          {withBag.length > 0 && (
            <section>
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3.5">
                <h2 className="text-base font-semibold">Bolsa de horas disponible</h2>
                <p className="text-[13px] text-[#56616d]">Horas que le quedan a cada cliente</p>
              </div>
              <div className="grid gap-3.5 grid-cols-[repeat(auto-fill,minmax(min(100%,256px),1fr))]">
                {withBag.map((c) => (
                  <article key={c.id} className="flex flex-col rounded-xl border border-[#e1e6ea] bg-white p-4">
                    <Who client={c} />
                    <Hours client={c} />
                    <Requests client={c} className="mt-4" />
                    <Actions client={c} />
                  </article>
                ))}
              </div>
            </section>
          )}

          {withoutBag.length > 0 && (
            <section>
              <h2 className="mb-3 text-base font-semibold">Sin bolsa configurada</h2>
              <div className="grid gap-3.5 grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))]">
                {withoutBag.map((c) => (
                  <article key={c.id} className="flex flex-col rounded-xl border border-[#e1e6ea] bg-white p-3.5">
                    <Who client={c} />
                    <Requests client={c} className="mt-3" />
                    <Actions client={c} />
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

type ClientCard = {
  id: string;
  name: string;
  code: string | null;
  color: string | null;
  href: string;
  tasksHref: string;
  contracted: number;
  cycleMonths: number;
  available: number;
  extra: number;
  total: number;
  open: number;
};

function Who({ client: c }: { client: ClientCard }) {
  return (
    <div className="flex items-center gap-2.5">
      <ClientMark name={c.name} color={c.color} />
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold leading-5 [overflow-wrap:anywhere]">
          <Link href={c.href} className="hover:text-[#1d7068] hover:underline">
            {c.name}
          </Link>
        </h3>
        {c.code && <p className="text-xs text-[#56616d]">{c.code}</p>}
      </div>
    </div>
  );
}

function Hours({ client: c }: { client: ClientCard }) {
  const monthly = c.cycleMonths === 1;
  const quota = monthly ? "cupo mensual" : "cupo del ciclo";
  const over = Math.max(0, c.available - c.contracted);
  const empty = c.available <= 0 || c.extra > 0;
  // Con saldo sobre el cupo (arrastre o ajustes), la barra completa es el
  // saldo: primero el cupo y luego, más claro, lo que lo excede.
  const quotaPct = over > 0 ? (c.contracted / c.available) * 100 : Math.max(0, (c.available / c.contracted) * 100);
  return (
    <div className="mt-4">
      <p>
        <span className={`block text-[32px] font-semibold leading-8 tracking-[-0.8px] ${empty ? "text-[#b3262e]" : ""}`}>
          {hoursLabel(c.available)}
        </span>
        <span className="mt-1.5 block text-[13px] text-[#56616d]">
          de {hoursLabel(c.contracted)} cada {monthly ? "mes" : `${c.cycleMonths} meses`}
        </span>
      </p>
      <div
        aria-hidden="true"
        className={`mt-2.5 flex h-1.5 overflow-hidden rounded-[3px] ${empty ? "bg-[#f3cccd]" : "bg-[#e9edf0]"}`}
      >
        <span className="bg-[#64d8ce]" style={{ width: `${quotaPct}%` }} />
        {over > 0 && <span className="flex-1 border-l-2 border-white bg-[#b5ebe6]" />}
      </div>
      <p className={`mt-2 text-[12.5px] ${empty ? "font-semibold text-[#b3262e]" : "text-[#56616d]"}`}>
        {c.extra > 0
          ? `+${hoursLabel(c.extra)} extra este ciclo`
          : c.available <= 0
            ? "Sin horas disponibles"
            : over > 0
              ? `${hoursLabel(over)} por sobre el ${quota}`
              : `${Math.round(quotaPct)}% del ${quota}`}
      </p>
    </div>
  );
}

function Requests({ client: c, className }: { client: ClientCard; className: string }) {
  return (
    <p className={`${className} text-[13px] text-[#56616d]`}>
      <span className="font-semibold text-[#0c1825]">
        {c.open} {c.open === 1 ? "abierta" : "abiertas"}
      </span>{" "}
      de {c.total} {c.total === 1 ? "solicitud" : "solicitudes"}
    </p>
  );
}

function Actions({ client: c }: { client: ClientCard }) {
  const cls = "flex h-8 flex-1 items-center justify-center whitespace-nowrap rounded-[7px] border border-black px-2 text-[12.5px] font-semibold";
  return (
    <div className="mt-auto flex gap-1.5 pt-3.5">
      <Link href={c.tasksHref} aria-label={`Ver tareas de ${c.name}`} className={`${cls} bg-black text-white hover:bg-[#2a3540]`}>
        Ver tareas
      </Link>
      <Link href={`${c.href}/reporte`} aria-label={`Ver reporte de ${c.name}`} className={`${cls} bg-white text-black hover:bg-[#f4f6f8]`}>
        Ver reporte
      </Link>
    </div>
  );
}
