"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { logout } from "@/app/actions";
import { Avatar } from "./ui";
import { hasAccess, canManageClients, type ActionId, type Capabilities } from "@/lib/permissions";

type NavItem = { href: string; label: string; icon: string; cap?: ActionId; external?: boolean };

// Uso diario arriba y suelto; el resto en grupos desplegables para que el
// menú de quien tiene todos los permisos quepa en 1366×768. Un grupo que
// para alguien tendría un solo enlace se muestra suelto (ver Sidebar).
const groups: { label: string | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [
      { href: "/mi-espacio", label: "Mi espacio", icon: "▣" },
      { href: "/seguimientos", label: "Seguimientos", icon: "✓" },
      { href: "/tablero", label: "Tablero", icon: "▦" },
      { href: "/solicitudes", label: "Solicitudes", icon: "☰" },
    ],
  },
  {
    label: "Clientes y proyectos",
    items: [
      { href: "/clientes", label: "Clientes", icon: "◎", cap: "clients.view" },
      { href: "/proyectos", label: "Proyectos", icon: "◫", cap: "projects.view" },
      { href: "/bolsa", label: "Bolsa de horas", icon: "◷", cap: "clients.view" },
      { href: "/portal", label: "Portal del cliente", icon: "◑", external: true },
    ],
  },
  {
    label: "Calidad y sitios",
    items: [
      { href: "/protocolos", label: "Protocolos", icon: "◇" },
      { href: "/monitor", label: "Monitor WP", icon: "◉", cap: "monitor.view" },
    ],
  },
  {
    label: "Equipo y reportes",
    items: [
      { href: "/equipo", label: "Mi equipo", icon: "♟", cap: "team.view_load" },
      { href: "/dashboard", label: "Dashboard general", icon: "▤", cap: "clients.view" },
      { href: "/notificaciones", label: "Notificaciones", icon: "✷", cap: "clients.view" },
    ],
  },
];
const items: NavItem[] = [
  ...groups.flatMap((g) => g.items),
  { href: "/admin", label: "Administración", icon: "⚙" },
];

// Vista de origen de una tarea: la última página (con sus filtros) que no
// era una ficha de tarea, guardada por pestaña. Así el menú, el breadcrumb
// y el "eliminar" devuelven a donde estaba la persona, no a Solicitudes.
const ORIGIN_KEY = "rgc:origen";
const isTaskPath = (p: string) => /^\/solicitudes\/[^/]+/.test(p);
export function readOrigin(): string | null {
  try {
    return sessionStorage.getItem(ORIGIN_KEY);
  } catch {
    return null;
  }
}
const itemFor = (path: string) => items.find((i) => path === i.href || path.startsWith(i.href + "/"));

export function BackLink() {
  const [back, setBack] = useState({ href: "/solicitudes", label: "Solicitudes" });
  useEffect(() => {
    const origin = readOrigin();
    const it = origin && itemFor(origin.split("?")[0]);
    if (origin && it) setBack({ href: origin, label: it.label });
  }, []);
  return (
    <Link href={back.href} className="text-xs text-[#6b7280] hover:underline">
      ← {back.label}
    </Link>
  );
}

export function Sidebar({
  user,
}: {
  user: {
    name: string;
    email: string;
    color?: string | null;
    photo?: string | null;
    roleCodes: string[];
    roleNames: string[];
    capabilities: Capabilities;
  };
}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => {
    if (isTaskPath(pathname)) return setOrigin(readOrigin());
    const here = search ? `${pathname}?${search}` : pathname;
    try {
      sessionStorage.setItem(ORIGIN_KEY, here);
    } catch {}
    setOrigin(here);
  }, [pathname, search]);
  const activePath = isTaskPath(pathname) && origin ? origin.split("?")[0] : pathname;
  // Rec. #86 — el sidebar fijo de 240px no cabía en tablet/mobile. Bajo
  // el breakpoint md se convierte en un cajón (drawer) que se abre con el
  // botón hamburguesa; desde md hacia arriba vuelve al sidebar estático
  // de siempre (md:static md:translate-x-0 anula el drawer).
  const [open, setOpen] = useState(false);
  const closeOnNavigate = () => setOpen(false);

  const isActive = (href: string) => activePath === href || activePath.startsWith(href + "/");
  const visible = groups.map((g) => ({
    ...g,
    items: g.items.filter((it) => !it.cap || hasAccess(user.capabilities, it.cap)),
  }));
  // Grupos abiertos: el de la página actual se abre solo; lo que la persona
  // abre o cierra a mano se respeta mientras navega (el layout no se
  // desmonta entre páginas).
  const activeGroup = visible.find((g) => g.label && g.items.some((it) => isActive(it.href)))?.label;
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(activeGroup ? [activeGroup] : []));
  useEffect(() => {
    if (activeGroup) setOpenGroups((s) => (s.has(activeGroup) ? s : new Set(s).add(activeGroup)));
  }, [activeGroup]);
  const toggleGroup = (label: string, isOpen: boolean) =>
    setOpenGroups((s) => {
      if (s.has(label) === isOpen) return s;
      const next = new Set(s);
      if (isOpen) next.add(label);
      else next.delete(label);
      return next;
    });

  const link = (it: NavItem, nested = false) => (
    <Link
      key={it.href}
      href={it.href}
      target={it.external ? "_blank" : undefined}
      onClick={closeOnNavigate}
      className={`mb-0.5 flex items-center gap-3 rounded-lg py-2 text-sm transition ${nested ? "pl-5 pr-3" : "px-3"} ${
        isActive(it.href) && !it.external
          ? "bg-[#0bdbcf]/10 font-semibold text-[#0bdbcf]"
          : "text-white/80 hover:bg-white/5 hover:text-white"
      }`}
    >
      <span className="w-4 text-center text-base leading-5" aria-hidden="true">
        {it.icon}
      </span>
      {it.label}
      {it.external && <span className="ml-auto text-xs text-white/40" aria-hidden="true">↗</span>}
    </Link>
  );

  return (
    <>
      <div className="flex items-center justify-between border-b border-[#0e2436] bg-[#081826] px-4 py-2.5 md:hidden">
        <Image src="/brand/logo.png" alt="REVO" width={84} height={37} />
        <button
          type="button"
          aria-label={open ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="rounded-md p-2 text-lg text-white/80 hover:bg-white/10 hover:text-white"
        >
          {open ? "✕" : "☰"}
        </button>
      </div>

      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-screen w-60 shrink-0 flex-col border-r border-[#0e2436] bg-[#081826] transition-transform duration-200 md:static md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="hidden px-5 pb-3 pt-4 md:block">
          <Image
            src="/brand/logo.png"
            alt="REVO"
            width={104}
            height={46}
            priority
          />
          <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/60">
            Gestión de clientes
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2 [scrollbar-color:rgb(255_255_255/0.2)_transparent]">
          <Link
            href="/solicitar"
            onClick={closeOnNavigate}
            className="mb-3 flex items-center justify-center gap-2 rounded-lg bg-[#0bdbcf] px-3 py-2 text-sm font-semibold text-[#081826] hover:bg-[#0bdbcf]/90"
          >
            <span aria-hidden="true">+</span>
            Nueva solicitud
          </Link>
          {visible.map((g) => {
            if (g.items.length === 0) return null;
            if (!g.label || g.items.length === 1) return g.items.map((it) => link(it));
            return (
              <details
                key={g.label}
                open={openGroups.has(g.label)}
                onToggle={(e) => toggleGroup(g.label!, e.currentTarget.open)}
                className="group mt-1"
              >
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/50 hover:text-white/80 [&::-webkit-details-marker]:hidden">
                  <span className="w-3 text-center transition group-open:rotate-90" aria-hidden="true">
                    ▸
                  </span>
                  {g.label}
                </summary>
                {g.items.map((it) => link(it, true))}
              </details>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 border-t border-white/10 p-3">
          <Link
            href="/perfil"
            onClick={closeOnNavigate}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 -m-1 hover:bg-white/5"
          >
            <Avatar name={user.name} color={user.color} photo={user.photo} size={30} />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold text-white">
                {user.name}
              </div>
              <div className="truncate text-[11px] text-white/60">
                {user.roleNames.length > 0 ? user.roleNames.join(", ") : "Sin rol asignado"}
              </div>
            </div>
          </Link>
          {canManageClients(user) && (
            <Link
              href="/admin"
              onClick={closeOnNavigate}
              title="Administración"
              aria-label="Administración"
              className={`rounded-md p-2 text-base hover:bg-white/5 hover:text-white ${
                isActive("/admin") ? "text-[#0bdbcf]" : "text-white/70"
              }`}
            >
              ⚙
            </Link>
          )}
          <form action={logout}>
            <button
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="rounded-md p-2 text-base text-white/70 hover:bg-white/5 hover:text-white"
            >
              ⏻
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
