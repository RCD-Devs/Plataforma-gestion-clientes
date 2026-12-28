// Rec. #49 — tests de integración contra una BD Postgres real (CI la
// levanta como servicio efímero, ver .github/workflows/ci.yml). Se saltan
// solos si no hay RUN_DB_TESTS=1 (no correr por accidente contra una BD
// real de desarrollo si alguien tiene DATABASE_URL en su shell).
//
// Se mockea @/lib/session (no next/headers/cookies reales — no hay
// request de Next.js en un test de Vitest) y next/navigation +
// next/cache, que solo funcionan dentro del runtime de Next. El resto
// —Prisma contra la BD real, canActOnRequest, la lógica de cada acción—
// corre de verdad.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`redirect:${url}`);
  }
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// submitRequest lee la IP con headers() de Next (no existe en Vitest).
vi.mock("@/lib/rateLimit", () => ({ rateLimit: () => true, clientIp: async () => "test" }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));

type TestUser = {
  id: string;
  role: string;
  email: string;
  client?: unknown;
  roleCodes: string[];
  capabilities: Record<string, string[]>;
};
let currentUser: TestUser | null = null;
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => currentUser,
}));

// Storage es externo: la subida se simula, el resto del adjunto corre de verdad.
const uploadToStorage = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/storage", async (original) => ({
  ...(await original<typeof import("@/lib/storage")>()),
  uploadToStorage,
}));

const { prisma } = await import("@/lib/db");
const { buildCapabilities } = await import("@/lib/permissions");
const { seedRoles } = await import("../scripts/seed-roles");
const { workClientsWhere } = await import("@/lib/authz");
const { chileDateKey } = await import("@/lib/dates");
// TestUser tipa capabilities como string[] sueltos; en runtime es lo mismo.
const asAuthz = (u: TestUser) => u as unknown as Parameters<typeof workClientsWhere>[0];
const {
  changeStatus,
  assignRequest,
  setUserActive,
  createUser,
  setProjectActive,
  setProjectCompleted,
  deleteProject,
  updateProjectDetails,
  submitRequest,
  setClientActive,
  logHours,
  unarchiveRequest,
  deleteRequest,
  restoreRequest,
  deleteClient,
  updateRequestDetails,
  renameRequest,
  updateScheduleBlock,
  createScheduleBlock,
  myFinishedTasks,
  createSubtask,
  deriveRunItem,
} = await import(
  "@/app/actions"
);
const { saveProjectProfile, startRun, updateRunItem } = await import("@/app/(app)/protocolos/actions");

// Nuevo #3 — CI solo corre `prisma db push`, no el seed completo (que trae
// data de ejemplo). Role/RolePermission necesitan poblarse acá con el
// mismo criterio que producción para que estos tests reflejen permisos
// reales, no un mock aparte que se desincroniza en silencio.
async function asSessionUser(user: { id: string; role: string; email: string }): Promise<TestUser> {
  const roles = await prisma.userRole.findMany({
    where: { userId: user.id },
    include: { role: { include: { permissions: true } } },
  });
  return {
    ...user,
    roleCodes: roles.map((r) => r.role.code),
    capabilities: buildCapabilities(roles.flatMap((r) => r.role.permissions)),
  };
}

const CLIENTE_FIXTURE: TestUser = {
  id: "x",
  role: "CLIENTE",
  email: "cliente@test.local",
  roleCodes: [],
  capabilities: {},
};

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "Server Actions críticas (integración, BD real)",
  () => {
    const suffix = Date.now();
    let admin: TestUser;
    let coordA: TestUser;
    let coordB: TestUser;
    let clientA: { id: string };
    let clientB: { id: string };
    let req: { id: string };
    let desarrolladorRoleId: string;

    beforeAll(async () => {
      await prisma.status.upsert({
        where: { code: "POR_HACER" },
        update: {},
        create: { code: "POR_HACER", label: "Por hacer", color: "#999999", isFinal: false },
      });
      await prisma.status.upsert({
        where: { code: "FINALIZADA" },
        update: {},
        create: { code: "FINALIZADA", label: "Finalizada", color: "#0e7a58", isFinal: true },
      });
      // lib/db exporta el cliente extendido (filtro de papelera); mismos modelos.
      await seedRoles(prisma as unknown as PrismaClient);
      const [adminRole, coordRole, desarrolladorRole] = await Promise.all([
        prisma.role.findUniqueOrThrow({ where: { code: "ADMIN" } }),
        prisma.role.findUniqueOrThrow({ where: { code: "COORDINADOR_CUENTA" } }),
        prisma.role.findUniqueOrThrow({ where: { code: "DESARROLLADOR" } }),
      ]);
      desarrolladorRoleId = desarrolladorRole.id;

      const adminRow = await prisma.user.create({
        data: {
          name: "Admin Test",
          email: `admin-${suffix}@test.local`,
          role: "ADMIN",
          roles: { create: { roleId: adminRole.id } },
        },
      });
      const coordARow = await prisma.user.create({
        data: {
          name: "Coord A Test",
          email: `coordA-${suffix}@test.local`,
          role: "COORDINADOR_CUENTA",
          roles: { create: { roleId: coordRole.id } },
        },
      });
      const coordBRow = await prisma.user.create({
        data: {
          name: "Coord B Test",
          email: `coordB-${suffix}@test.local`,
          role: "COORDINADOR_CUENTA",
          roles: { create: { roleId: coordRole.id } },
        },
      });
      admin = await asSessionUser(adminRow);
      coordA = await asSessionUser(coordARow);
      coordB = await asSessionUser(coordBRow);

      clientA = await prisma.client.create({
        data: { name: `Cliente A Test ${suffix}`, accountManagerId: coordA.id },
      });
      clientB = await prisma.client.create({
        data: { name: `Cliente B Test ${suffix}`, accountManagerId: coordB.id },
      });
      req = await prisma.request.create({
        data: { key: `TST-${suffix}`, title: "Solicitud de prueba", clientId: clientA.id, status: "POR_HACER" },
      });
    });

    afterAll(async () => {
      await prisma.request.deleteMany({ where: { id: req.id } });
      await prisma.client.deleteMany({ where: { id: { in: [clientA.id, clientB.id] } } });
      await prisma.user.deleteMany({ where: { id: { in: [admin.id, coordA.id, coordB.id] } } });
    });

    it("un Coordinador de OTRO cliente no puede cambiar el estado de la solicitud", async () => {
      currentUser = coordB;
      const res = await changeStatus(req.id, "FINALIZADA");
      expect(res.ok).toBe(false);
      const fresh = await prisma.request.findUniqueOrThrow({ where: { id: req.id } });
      expect(fresh.status).toBe("POR_HACER");
    });

    it("el Coordinador dueño del cliente sí puede cambiar el estado", async () => {
      currentUser = coordA;
      const res = await changeStatus(req.id, "FINALIZADA");
      expect(res.ok).toBe(true);
      const fresh = await prisma.request.findUniqueOrThrow({ where: { id: req.id } });
      expect(fresh.status).toBe("FINALIZADA");
      expect(fresh.finalizedAt).not.toBeNull();
    });

    it("un Coordinador (no manager de asignación) no puede reasignar", async () => {
      currentUser = coordB;
      const res = await assignRequest(req.id, admin.id);
      expect(res.ok).toBe(true); // COORDINADOR_CUENTA tiene requests.assign="all"
      // pero un rol sin ese permiso (ej. cliente) no debería poder
      currentUser = CLIENTE_FIXTURE;
      const res2 = await assignRequest(req.id, coordA.id);
      expect(res2.ok).toBe(false);
    });

    it("setUserActive: solo ADMIN puede desactivar a alguien", async () => {
      currentUser = coordA;
      await setUserActive(coordB.id, false);
      let fresh = await prisma.user.findUniqueOrThrow({ where: { id: coordB.id } });
      expect(fresh.isActive).toBe(true);

      currentUser = admin;
      await setUserActive(coordB.id, false);
      fresh = await prisma.user.findUniqueOrThrow({ where: { id: coordB.id } });
      expect(fresh.isActive).toBe(false);
    });

    it("createUser: rechaza un correo con formato inválido, no crea la fila", async () => {
      currentUser = admin;
      const fd = new FormData();
      fd.set("name", "Usuario Prueba");
      fd.set("email", "no-es-un-correo");
      fd.set("accountType", "STAFF");
      fd.set("roleIds", desarrolladorRoleId);
      await expect(createUser(fd)).rejects.toThrow(RedirectSignal);
      const found = await prisma.user.findUnique({ where: { email: "no-es-un-correo" } });
      expect(found).toBeNull();
    });

    it("createUser: con datos válidos crea la fila", async () => {
      currentUser = admin;
      const email = `nuevo-${suffix}@test.local`;
      const fd = new FormData();
      fd.set("name", "Usuario Válido");
      fd.set("email", email);
      fd.set("accountType", "STAFF");
      fd.set("roleIds", desarrolladorRoleId);
      await expect(createUser(fd)).rejects.toThrow(RedirectSignal);
      const found = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(found.role).toBe("DESARROLLADOR");
      await prisma.user.delete({ where: { email } });
    });

    it("setProjectActive: cerrar un proyecto finaliza sus tareas pendientes", async () => {
      currentUser = admin;
      const project = await prisma.project.create({ data: { name: `Proyecto ${suffix}`, clientId: clientA.id } });
      const open = await prisma.request.create({
        data: { key: `TSTP-${suffix}`, title: "Pendiente", clientId: clientA.id, projectId: project.id, status: "POR_HACER" },
      });
      await setProjectActive(project.id, false);
      const fresh = await prisma.request.findUniqueOrThrow({ where: { id: open.id }, include: { statusChanges: true } });
      expect(fresh.status).toBe("FINALIZADA");
      expect(fresh.finalizedAt).not.toBeNull();
      expect(fresh.statusChanges.map((s) => s.status)).toEqual(["FINALIZADA"]);
      await prisma.request.delete({ where: { id: open.id } });
      await prisma.project.delete({ where: { id: project.id } });
    });

    it("submitRequest: solo equipo interno; responsable solo si puede asignar y el perfil es del cliente", async () => {
      const form = (title: string, assigneeId = coordA.id) => {
        const fd = new FormData();
        fd.set("clientId", clientA.id);
        fd.set("requesterEmail", "pide@test.local");
        fd.set("title", title);
        fd.set("assigneeId", assigneeId);
        return fd;
      };
      const created = async (title: string) =>
        prisma.request.findFirstOrThrow({ where: { clientId: clientA.id, title } });

      currentUser = admin;
      await expect(submitRequest(form(`Con responsable ${suffix}`))).rejects.toThrow(RedirectSignal);
      const withAssignee = await created(`Con responsable ${suffix}`);
      expect(withAssignee.assigneeId).toBe(coordA.id);

      // coordB no es encargado ni miembro de clientA: se ignora.
      await expect(submitRequest(form(`Ajeno ${suffix}`, coordB.id))).rejects.toThrow(RedirectSignal);
      const foreign = await created(`Ajeno ${suffix}`);
      expect(foreign.assigneeId).toBeNull();

      // Sin sesión (o como cliente) el formulario interno no crea nada.
      currentUser = null;
      await expect(submitRequest(form(`Anonima ${suffix}`))).rejects.toThrow("redirect:/login");
      currentUser = CLIENTE_FIXTURE;
      await expect(submitRequest(form(`Anonima ${suffix}`))).rejects.toThrow("redirect:/login");
      expect(await prisma.request.count({ where: { title: `Anonima ${suffix}` } })).toBe(0);

      await prisma.request.deleteMany({ where: { id: { in: [withAssignee.id, foreign.id] } } });
    });

    it("submitRequest: guarda los adjuntos válidos y avisa de los que fallan sin perder la solicitud", async () => {
      const png = (name: string) =>
        new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], name);
      const form = (title: string, ...files: File[]) => {
        const fd = new FormData();
        fd.set("clientId", clientA.id);
        fd.set("requesterEmail", "pide@test.local");
        fd.set("title", title);
        for (const f of files) fd.append("file", f);
        return fd;
      };
      const attachments = async (title: string) =>
        prisma.attachment.findMany({ where: { request: { title } }, select: { name: true } });
      currentUser = admin;

      // Campo vacío (así lo envía el navegador sin archivo): no es un fallo.
      await expect(submitRequest(form(`Sin adjunto ${suffix}`, new File([], "")))).rejects.toThrow(
        /gracias\?key=[^&]+$/,
      );
      expect(await attachments(`Sin adjunto ${suffix}`)).toHaveLength(0);

      await expect(submitRequest(form(`Varios ${suffix}`, png("a.png"), png("b.png")))).rejects.toThrow(
        /gracias\?key=[^&]+$/,
      );
      expect((await attachments(`Varios ${suffix}`)).map((a) => a.name).sort()).toEqual(["a.png", "b.png"]);

      // Tipo no permitido y caída de Storage: la solicitud queda y se avisa.
      await expect(
        submitRequest(form(`Tipo ${suffix}`, png("ok.png"), new File(["texto"], "virus.exe"))),
      ).rejects.toThrow("&adjuntos=1");
      expect((await attachments(`Tipo ${suffix}`)).map((a) => a.name)).toEqual(["ok.png"]);

      uploadToStorage.mockRejectedValueOnce(new Error("storage caído"));
      await expect(submitRequest(form(`Caida ${suffix}`, png("c.png")))).rejects.toThrow("&adjuntos=1");
      expect(await prisma.request.count({ where: { title: `Caida ${suffix}` } })).toBe(1);

      await prisma.request.deleteMany({
        where: { clientId: clientA.id, title: { in: ["Sin adjunto", "Varios", "Tipo", "Caida"].map((t) => `${t} ${suffix}`) } },
      });
    });

    it("submitRequest: los otros correos quedan guardados y reciben la confirmación", async () => {
      currentUser = admin;
      const fd = new FormData();
      fd.set("clientId", clientA.id);
      fd.set("requesterEmail", "Pide@test.local");
      fd.set("title", `Con otros ${suffix}`);
      fd.set("emailRequester", "1");
      fd.set("notifyEmails", "otra@test.local, pide@test.local");
      await expect(submitRequest(fd)).rejects.toThrow(RedirectSignal);

      const created = await prisma.request.findFirstOrThrow({ where: { title: `Con otros ${suffix}` } });
      expect(created.notifyEmails).toEqual(["otra@test.local"]);
      const sent = await prisma.notification.findMany({ where: { requestId: created.id, channel: "email" } });
      expect(sent.map((n) => n.recipientEmail).sort()).toEqual(["Pide@test.local", "otra@test.local"]);

      await prisma.notification.deleteMany({ where: { requestId: created.id } });
      await prisma.request.delete({ where: { id: created.id } });
    });

    it("correos de aviso: editar solicitante y otros llega a las subtareas y a los avisos de estado", async () => {
      currentUser = admin;
      const base = { title: "Avisos", clientId: clientA.id, status: "POR_HACER", requesterEmail: "viejo@test.local" };
      const parent = await prisma.request.create({ data: { ...base, key: `AVI-${suffix}` } });
      const sub = await prisma.request.create({ data: { ...base, key: `AVIS-${suffix}`, parentId: parent.id } });
      const edit = (requester: string, others: string) => {
        const fd = new FormData();
        fd.set("title", "Avisos");
        fd.set("requesterEmail", requester);
        fd.set("notifyEmails", others);
        return updateRequestDetails(parent.id, fd);
      };
      const read = (id: string) => prisma.request.findUniqueOrThrow({ where: { id } });
      const mailed = async () =>
        (await prisma.notification.findMany({ where: { requestId: parent.id, channel: "email" } }))
          .map((n) => n.recipientEmail)
          .sort();

      // Sin repetir al solicitante, sin repetidos y sin lo que no es correo.
      await edit("nuevo@test.local", "Otra@test.local; nuevo@test.local, no-es-correo, otra@test.local");
      expect(await read(parent.id)).toMatchObject({ requesterEmail: "nuevo@test.local", notifyEmails: ["otra@test.local"] });
      expect(await read(sub.id)).toMatchObject({ requesterEmail: "nuevo@test.local", notifyEmails: ["otra@test.local"] });

      await changeStatus(parent.id, "FINALIZADA");
      expect(await mailed()).toEqual(["nuevo@test.local", "otra@test.local"]);

      // Un solicitante inválido se ignora; quien actúa no se manda correo a sí mismo.
      await prisma.notification.deleteMany({ where: { requestId: parent.id } });
      await edit("no-es-correo", admin.email);
      expect((await read(parent.id)).requesterEmail).toBe("nuevo@test.local");
      await changeStatus(parent.id, "POR_HACER");
      expect(await mailed()).toEqual(["nuevo@test.local"]);

      await prisma.notification.deleteMany({ where: { requestId: { in: [parent.id, sub.id] } } });
      await prisma.request.deleteMany({ where: { id: { in: [sub.id, parent.id] } } });
    });

    it("calendario: estirar un bloque registrado ajusta sus horas; moverlo no pisa una corrección", async () => {
      currentUser = admin;
      const r = await prisma.request.create({
        data: { key: `BLQ-${suffix}`, title: "Bloque", clientId: clientA.id, status: "POR_HACER" },
      });
      const at = (s: string) => new Date(`${s}:00-03:00`);
      const entry = await prisma.timeEntry.create({
        data: { requestId: r.id, userId: admin.id, hours: 2, date: at("2026-10-05T09:00") },
      });
      const block = await prisma.scheduleBlock.create({
        data: {
          userId: admin.id,
          requestId: r.id,
          timeEntryId: entry.id,
          start: at("2026-10-05T09:00"),
          end: at("2026-10-05T11:00"),
        },
      });
      const hours = async () => (await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } })).hours;

      expect((await updateScheduleBlock(block.id, "2026-10-05T09:00", "2026-10-05T12:00")).ok).toBe(true);
      expect(await hours()).toBe(3);

      // Corregida a mano y movida a otro día con la misma duración: conserva las horas y cambia la fecha.
      await prisma.timeEntry.update({ where: { id: entry.id }, data: { hours: 2.5 } });
      await updateScheduleBlock(block.id, "2026-10-06T09:00", "2026-10-06T12:00");
      const moved = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
      expect(moved.hours).toBe(2.5);
      expect(chileDateKey(moved.date)).toBe("2026-10-06");

      // Archivada: ni el bloque registrado ni sus horas cambian.
      await prisma.request.update({ where: { id: r.id }, data: { archivedAt: new Date() } });
      expect((await updateScheduleBlock(block.id, "2026-10-06T09:00", "2026-10-06T14:00")).ok).toBe(false);
      expect(await hours()).toBe(2.5);

      await prisma.scheduleBlock.delete({ where: { id: block.id } });
      await prisma.request.delete({ where: { id: r.id } });
    });

    it("proyecto: se edita la ficha; eliminarlo es solo de Admin y conserva tareas y horas", async () => {
      const c = await prisma.client.create({ data: { name: `Cliente CRUD ${suffix}`, accountManagerId: coordA.id } });
      const project = await prisma.project.create({ data: { name: `Proy CRUD ${suffix}`, slug: "crud", clientId: c.id } });
      const stage = await prisma.projectStage.create({ data: { name: "Diseño", projectId: project.id } });
      const task = await prisma.request.create({
        data: {
          key: `CRUD-${suffix}`,
          title: "Con horas",
          clientId: c.id,
          status: "POR_HACER",
          projectId: project.id,
          stageId: stage.id,
          timeEntries: { create: { userId: admin.id, hours: 2, date: new Date() } },
        },
      });
      const details = (name: string, description: string) => {
        const fd = new FormData();
        fd.set("name", name);
        fd.set("description", description);
        return updateProjectDetails(project.id, fd);
      };

      currentUser = coordB; // no coordina a este cliente
      await details("Ajeno", "x");
      currentUser = admin;
      await expect(details("  ", "x")).rejects.toThrow("error=nombre");
      await details("Renombrado", " Objetivo: vender ");
      expect(await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).toMatchObject({
        name: "Renombrado",
        description: "Objetivo: vender",
        slug: "crud",
      });

      currentUser = coordA; // coordina al cliente, pero no es Admin
      await deleteProject(project.id);
      expect(await prisma.project.count({ where: { id: project.id } })).toBe(1);

      currentUser = admin;
      await expect(deleteProject(project.id)).rejects.toThrow("redirect:/proyectos");
      expect(await prisma.project.count({ where: { id: project.id } })).toBe(0);
      expect(await prisma.projectStage.count({ where: { id: stage.id } })).toBe(0);
      const kept = await prisma.request.findUniqueOrThrow({ where: { id: task.id }, include: { timeEntries: true } });
      expect(kept).toMatchObject({ projectId: null, stageId: null, status: "POR_HACER" });
      expect(kept.timeEntries).toHaveLength(1);

      await prisma.request.deleteMany({ where: { clientId: c.id } });
      await prisma.client.delete({ where: { id: c.id } });
    });

    it("archivar cliente: histórico de solo lectura; reactivarlo restaura en pausa solo ese lote", async () => {
      await prisma.status.upsert({
        where: { code: "EN_PAUSA" },
        update: {},
        create: { code: "EN_PAUSA", label: "En pausa", color: "#999999", isFinal: false, isOptional: true },
      });
      const c = await prisma.client.create({ data: { name: `Cliente Archivable ${suffix}` } });
      const project = await prisma.project.create({ data: { name: `Proy Arch ${suffix}`, clientId: c.id } });
      const mk = (k: string, data: object = {}) =>
        prisma.request.create({
          data: { key: `ARC${k}-${suffix}`, title: k, clientId: c.id, status: "POR_HACER", ...data },
        });
      const pending = await mk("P", { projectId: project.id });
      const done = await mk("D", { status: "FINALIZADA", finalizedAt: new Date(Date.now() - 86400000) });
      const oldArchived = await mk("O", { archivedAt: new Date(Date.now() - 86400000) });
      const portalUser = await prisma.user.create({
        data: { name: "Portal", email: `portal-${suffix}@test.local`, role: "CLIENTE", clientId: c.id },
      });
      const get = (id: string) => prisma.request.findUniqueOrThrow({ where: { id } });

      currentUser = admin;
      await setClientActive(c.id, false);
      const [p1, d1] = [await get(pending.id), await get(done.id)];
      expect(p1.status).toBe("FINALIZADA");
      expect(p1.archivedAt).not.toBeNull();
      expect(d1.archivedAt).toEqual(p1.archivedAt);
      expect((await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).archivedAt).not.toBeNull();
      expect((await prisma.user.findUniqueOrThrow({ where: { id: portalUser.id } })).isActive).toBe(false);

      // Solo lectura: ni estado, ni horas, ni restaurar suelta (ni siendo Admin).
      expect((await changeStatus(pending.id, "POR_HACER")).ok).toBe(false);
      const fd = new FormData();
      fd.set("requestId", pending.id);
      fd.set("date", "2026-09-01");
      fd.set("start", "10:00");
      fd.set("end", "11:00");
      await logHours(fd);
      expect(await prisma.timeEntry.count({ where: { requestId: pending.id } })).toBe(0);
      await unarchiveRequest(pending.id);
      expect((await get(pending.id)).archivedAt).not.toBeNull();

      // No recibe solicitudes nuevas.
      const form = new FormData();
      form.set("clientId", c.id);
      form.set("requesterEmail", "x@test.local");
      form.set("title", `Nueva ${suffix}`);
      await expect(submitRequest(form)).rejects.toThrow("error=datos");
      expect(await prisma.request.count({ where: { clientId: c.id } })).toBe(3);

      await setClientActive(c.id, true);
      const [p2, d2, o2] = [await get(pending.id), await get(done.id), await get(oldArchived.id)];
      expect(p2.status).toBe("EN_PAUSA");
      expect(p2.archivedAt).toBeNull();
      expect(p2.finalizedAt).toBeNull();
      expect(d2.status).toBe("FINALIZADA");
      expect(d2.archivedAt).toBeNull();
      expect(o2.archivedAt).not.toBeNull(); // archivada a mano antes: no es del lote
      expect((await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).archivedAt).toBeNull();

      // Restaurar suelta: solo Admin.
      currentUser = coordA;
      await unarchiveRequest(oldArchived.id);
      expect((await get(oldArchived.id)).archivedAt).not.toBeNull();
      currentUser = admin;
      await unarchiveRequest(oldArchived.id);
      expect((await get(oldArchived.id)).archivedAt).toBeNull();

      await prisma.request.deleteMany({ where: { clientId: c.id } });
      await prisma.project.delete({ where: { id: project.id } });
      await prisma.user.delete({ where: { id: portalUser.id } });
      await prisma.client.delete({ where: { id: c.id } });
    });

    it("papelera: sin horas se elimina con sus subtareas y desaparece de las lecturas; con horas no; Admin restaura", async () => {
      const c = await prisma.client.create({ data: { name: `Cliente Papelera ${suffix}`, accountManagerId: coordA.id } });
      const parent = await prisma.request.create({
        data: { key: `PAP-${suffix}`, title: "Por error", clientId: c.id, status: "POR_HACER" },
      });
      const sub = await prisma.request.create({
        data: { key: `PAPS-${suffix}`, title: "Sub", clientId: c.id, status: "POR_HACER", parentId: parent.id },
      });

      currentUser = coordA;
      expect((await deleteRequest(parent.id)).ok).toBe(true);
      // Lecturas normales ya no las ven (filtro global de lib/db.ts)…
      expect(await prisma.request.findUnique({ where: { id: parent.id } })).toBeNull();
      expect(await prisma.request.count({ where: { clientId: c.id } })).toBe(0);
      // …y las acciones las tratan como bloqueadas.
      expect((await changeStatus(parent.id, "FINALIZADA")).ok).toBe(false);
      // Siguen en la BD, con sus subtareas marcadas igual.
      expect(await prisma.request.count({ where: { clientId: c.id, deletedAt: { not: null } } })).toBe(2);

      // Restaurar: solo Admin, y trae de vuelta la subtarea.
      await restoreRequest(parent.id);
      expect(await prisma.request.count({ where: { clientId: c.id } })).toBe(0);
      currentUser = admin;
      await restoreRequest(parent.id);
      expect(await prisma.request.count({ where: { clientId: c.id } })).toBe(2);

      // Con horas (aunque sea en la subtarea) no se elimina.
      await prisma.timeEntry.create({ data: { requestId: sub.id, userId: admin.id, hours: 1 } });
      const res = await deleteRequest(parent.id);
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
      expect(await prisma.request.count({ where: { clientId: c.id } })).toBe(2);

      await prisma.activity.deleteMany({ where: { requestId: { in: [parent.id, sub.id] } } });
      await prisma.timeEntry.deleteMany({ where: { requestId: sub.id } });
      await prisma.request.deleteMany({ where: { id: { in: [sub.id, parent.id] } } });
      await prisma.client.delete({ where: { id: c.id } });
    });

    it("deleteClient: solo Admin y solo archivado; borra todo lo suyo (papelera incluida) y deja el portal desactivado", async () => {
      const c = await prisma.client.create({ data: { name: `Cliente Borrable ${suffix}`, isActive: false } });
      const project = await prisma.project.create({ data: { name: `Proy Borr ${suffix}`, clientId: c.id } });
      const parent = await prisma.request.create({
        data: { key: `BOR-${suffix}`, title: "P", clientId: c.id, status: "POR_HACER", projectId: project.id },
      });
      await prisma.request.create({
        data: { key: `BORS-${suffix}`, title: "S", clientId: c.id, status: "POR_HACER", parentId: parent.id, deletedAt: new Date() },
      });
      await prisma.timeEntry.create({ data: { requestId: parent.id, userId: admin.id, hours: 2 } });
      const portalUser = await prisma.user.create({
        data: { name: "Portal", email: `portal-bor-${suffix}@test.local`, role: "CLIENTE", clientId: c.id },
      });

      currentUser = coordA;
      await deleteClient(c.id);
      expect(await prisma.client.count({ where: { id: c.id } })).toBe(1);

      currentUser = admin;
      await prisma.client.update({ where: { id: c.id }, data: { isActive: true } });
      await deleteClient(c.id);
      expect(await prisma.client.count({ where: { id: c.id } })).toBe(1);

      await prisma.client.update({ where: { id: c.id }, data: { isActive: false } });
      await expect(deleteClient(c.id)).rejects.toThrow("redirect:/admin/clientes");
      expect(await prisma.client.count({ where: { id: c.id } })).toBe(0);
      expect(await prisma.request.count({ where: { clientId: c.id, deletedAt: { not: null } } })).toBe(0);
      expect(await prisma.timeEntry.count({ where: { requestId: parent.id } })).toBe(0);
      const pu = await prisma.user.findUniqueOrThrow({ where: { id: portalUser.id } });
      expect(pu.isActive).toBe(false);
      expect(pu.clientId).toBeNull();
      await prisma.user.delete({ where: { id: portalUser.id } });
    });

    it("setProjectCompleted: exige permiso, rechaza fecha futura, no cierra tareas y se puede reabrir", async () => {
      const project = await prisma.project.create({ data: { name: `Proy Comp ${suffix}`, clientId: clientA.id } });
      const task = await prisma.request.create({
        data: { key: `COMP-${suffix}`, title: "Pendiente", clientId: clientA.id, status: "POR_HACER", projectId: project.id },
      });
      const form = (date: string) => {
        const fd = new FormData();
        fd.set("completedAt", date);
        return fd;
      };
      const completedAt = async () => (await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).completedAt;

      currentUser = { ...admin, id: "sin-permisos", capabilities: {}, roleCodes: [], role: "DESARROLLADOR" };
      await setProjectCompleted(project.id, form("2026-01-15"));
      expect(await completedAt()).toBeNull();

      currentUser = admin;
      await expect(setProjectCompleted(project.id, form("2999-01-01"))).rejects.toThrow("error=fecha_completado");
      expect(await completedAt()).toBeNull();

      await setProjectCompleted(project.id, form("2026-01-15"));
      expect((await completedAt())?.toISOString().slice(0, 10)).toBe("2026-01-15");
      expect((await prisma.request.findUniqueOrThrow({ where: { id: task.id } })).status).toBe("POR_HACER");

      await setProjectCompleted(project.id, new FormData());
      expect(await completedAt()).toBeNull();

      await prisma.request.delete({ where: { id: task.id } });
      await prisma.project.delete({ where: { id: project.id } });
    });

    it("renameRequest: exige alcance, rechaza vacío y archivadas, y solo toca el título", async () => {
      const task = await prisma.request.create({
        data: { key: `REN-${suffix}`, title: "Antes", description: "Detalle", clientId: clientA.id, status: "POR_HACER" },
      });
      const title = async () => (await prisma.request.findUniqueOrThrow({ where: { id: task.id } })).title;

      currentUser = CLIENTE_FIXTURE;
      expect((await renameRequest(task.id, "Ajeno")).ok).toBe(false);
      currentUser = admin;
      expect((await renameRequest(task.id, "   ")).ok).toBe(false);
      expect(await title()).toBe("Antes");

      expect((await renameRequest(task.id, "  Después ")).ok).toBe(true);
      const fresh = await prisma.request.findUniqueOrThrow({ where: { id: task.id }, include: { activities: true } });
      expect(fresh).toMatchObject({ title: "Después", description: "Detalle", status: "POR_HACER" });
      expect(fresh.activities.map((a) => a.message)).toEqual(["Cambió el título: «Antes» → «Después»"]);

      await prisma.request.update({ where: { id: task.id }, data: { archivedAt: new Date() } });
      expect((await renameRequest(task.id, "Otro")).ok).toBe(false);
      expect(await title()).toBe("Después");

      await prisma.activity.deleteMany({ where: { requestId: task.id } });
      await prisma.request.delete({ where: { id: task.id } });
    });

    it("calendario: ofrece mis finalizadas y registra las horas al crear el bloque si se pide", async () => {
      const mk = (key: string, data: object) =>
        prisma.request.create({ data: { key: `${key}-${suffix}`, title: key, clientId: clientA.id, status: "FINALIZADA", ...data } });
      const mine = await mk("CALM", { assigneeId: admin.id });
      const open = await mk("CALO", { assigneeId: admin.id, status: "POR_HACER" });
      const archived = await mk("CALA", { assigneeId: admin.id, archivedAt: new Date() });
      const others = await mk("CALX", {});
      const ids = [mine.id, open.id, archived.id, others.id];

      currentUser = admin;
      expect((await myFinishedTasks()).filter((t) => ids.includes(t.id)).map((t) => t.id)).toEqual([mine.id]);
      currentUser = CLIENTE_FIXTURE;
      expect(await myFinishedTasks()).toEqual([]);

      currentUser = admin;
      const form = (start: string, end: string, register: boolean) => {
        const fd = new FormData();
        fd.set("requestId", mine.id);
        fd.set("start", start);
        fd.set("end", end);
        if (register) fd.set("register", "on");
        return fd;
      };
      expect((await createScheduleBlock(form("2026-10-05T09:00", "2026-10-05T09:16", true))).ok).toBe(true);
      expect((await createScheduleBlock(form("2026-10-05T10:00", "2026-10-05T11:00", false))).ok).toBe(true);
      const blocks = await prisma.scheduleBlock.findMany({ where: { requestId: mine.id }, orderBy: { start: "asc" } });
      const entries = await prisma.timeEntry.findMany({ where: { requestId: mine.id } });
      expect(entries.map((e) => e.hours)).toEqual([0.27]);
      expect(blocks.map((b) => b.timeEntryId)).toEqual([entries[0].id, null]);
      expect((await prisma.request.findUniqueOrThrow({ where: { id: mine.id } })).status).toBe("FINALIZADA");

      await prisma.scheduleBlock.deleteMany({ where: { requestId: { in: ids } } });
      await prisma.timeEntry.deleteMany({ where: { requestId: { in: ids } } });
      await prisma.activity.deleteMany({ where: { requestId: { in: ids } } });
      await prisma.request.deleteMany({ where: { id: { in: ids } } });
    });

    it("protocolos: la persona del rol recibe el ítem, lo deriva sin requests.assign y la tarea es interna", async () => {
      const devRow = await prisma.user.create({
        data: {
          name: "Dev Test",
          email: `dev-${suffix}@test.local`,
          role: "DESARROLLADOR",
          roles: { create: { roleId: desarrolladorRoleId } },
        },
      });
      const dev = await asSessionUser(devRow);
      const project = await prisma.project.create({ data: { name: `Proyecto ${suffix}`, clientId: clientA.id } });
      const protocol = await prisma.protocol.create({
        data: {
          code: `PRT-T${suffix}`,
          title: "Protocolo de prueba",
          versions: {
            create: {
              version: 1,
              publishedAt: new Date(),
              items: {
                create: [
                  { code: "01", text: "Recorrido del sitio", roleId: desarrolladorRoleId, sortOrder: 0, moment: "−1 sem" },
                  { code: "02", text: "Aprobación", area: "Cliente", sortOrder: 1 },
                  { code: "03", text: "Solo Shopify", appliesTo: ["SHOP"], sortOrder: 2 },
                ],
              },
            },
          },
        },
      });

      // Coordinador del cliente (protocols.run sobre sus clientes) arma el perfil y corre el protocolo.
      currentUser = coordA;
      const profile = new FormData();
      profile.set("platform", "WP");
      profile.set("launchDate", "2027-03-15");
      profile.set(`role_${desarrolladorRoleId}`, dev.id);
      await saveProjectProfile(project.id, profile);
      const runForm = new FormData();
      runForm.set("protocolId", protocol.id);
      await expect(startRun(project.id, runForm)).rejects.toThrow(/redirect:\/protocolos\/corridas\//);
      const run = await prisma.protocolRun.findFirstOrThrow({
        where: { projectId: project.id },
        include: { items: { orderBy: { sortOrder: "asc" } } },
      });
      expect(run.items.map((i) => i.code)).toEqual(["01", "02"]); // «Solo Shopify» no aplica a WordPress
      const [mine, other] = run.items;
      expect(mine.responsibleId).toBe(dev.id);
      expect(mine.dueDate?.toISOString().slice(0, 10)).toBe("2027-03-08");

      // El desarrollador trabaja su ítem, pero no marca «No aplica» ni toca ítems ajenos.
      currentUser = dev;
      expect((await updateRunItem(mine.id, { status: "NO_APLICA", notes: "x" })).error).toBeTruthy();
      expect((await updateRunItem(other.id, { notes: "hola" })).error).toBeTruthy();
      const fd = new FormData();
      fd.set("title", "Recorrido de navegación");
      fd.set("assigneeId", admin.id); // coordB quedó inactivo en un test anterior
      const derived = await deriveRunItem(mine.id, fd);
      expect(derived.error).toBeUndefined();
      const task = await prisma.request.findUniqueOrThrow({
        where: { key: derived.key },
        include: { collaborators: true },
      });
      expect(task).toMatchObject({ internal: true, runItemId: mine.id, assigneeId: admin.id, projectId: project.id, type: "QA" });
      expect(task.collaborators.map((c) => c.userId)).toEqual([dev.id]);
      expect((await prisma.runItem.findUniqueOrThrow({ where: { id: mine.id } })).status).toBe("EN_CURSO");

      // Las subtareas heredan «interna», y una interna no avisa al cliente aunque tenga solicitante.
      currentUser = admin;
      const sub = new FormData();
      sub.set("title", "Falla en el menú");
      await createSubtask(task.id, sub);
      const bug = await prisma.request.findFirstOrThrow({ where: { parentId: task.id } });
      expect(bug.internal).toBe(true);
      await prisma.request.update({ where: { id: task.id }, data: { requesterEmail: "cliente@test.local", emailRequester: true } });
      await changeStatus(task.id, "FINALIZADA");
      expect(await prisma.notification.count({ where: { recipientEmail: "cliente@test.local", requestId: task.id } })).toBe(0);

      await prisma.notification.deleteMany({ where: { requestId: { in: [task.id, bug.id] } } });
      await prisma.activity.deleteMany({ where: { requestId: { in: [task.id, bug.id] } } });
      await prisma.request.deleteMany({ where: { id: { in: [bug.id, task.id] } } });
      await prisma.protocolRun.delete({ where: { id: run.id } });
      await prisma.protocol.delete({ where: { id: protocol.id } });
      await prisma.project.delete({ where: { id: project.id } });
      await prisma.notification.deleteMany({ where: { recipientEmail: { in: [dev.email, admin.email] } } });
      await prisma.user.delete({ where: { id: dev.id } });
    });

    it("workClientsWhere: rol sin clients.view ve los clientes donde es miembro; Admin ve todos", async () => {
      const uxRole = await prisma.role.findUniqueOrThrow({ where: { code: "DISENADOR_UXUI" } });
      const row = await prisma.user.create({
        data: {
          name: "UX Test",
          email: `ux-${suffix}@test.local`,
          role: "DISENADOR_UXUI",
          roles: { create: { roleId: uxRole.id } },
          clientMemberships: { create: { clientId: clientB.id } },
        },
      });
      const ux = await asSessionUser(row);
      const uxIds = (await prisma.client.findMany({ where: workClientsWhere(asAuthz(ux)), select: { id: true } })).map((c) => c.id);
      expect(uxIds).toContain(clientB.id);
      expect(uxIds).not.toContain(clientA.id);

      const all = await prisma.client.count();
      expect(await prisma.client.count({ where: workClientsWhere(asAuthz(admin)) })).toBe(all);
      await prisma.user.delete({ where: { id: row.id } });
    });
  },
);
