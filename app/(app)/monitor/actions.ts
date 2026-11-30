"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser, type SessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { clientIp } from "@/lib/rateLimit";
import {
  decryptSecret,
  encryptSecret,
  ingestEndpoint,
  isMonitorConfigured,
  newPublicId,
  newSiteSecret,
  wpConfigBlock,
} from "@/lib/monitor/crypto";
import { evaluateSites } from "@/lib/monitor/store";

// Todas las acciones de Monitor WP exigen monitor.manage y quedan en
// AuditLog (quién, cuándo, desde qué IP). El secreto de un sitio solo
// sale de RGC por revealWpConfig/rotateSiteSecret, nunca en una página.

async function requireManager(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasAccess(user.capabilities, "monitor.manage")) redirect("/monitor");
  return user;
}

async function audit(user: SessionUser, type: string, detail: string) {
  await logAudit({ type, actorId: user.id, actorEmail: user.email, ip: await clientIp(), detail });
}

const str = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);

// Normaliza a origen + ruta, sin query ni fragmento: "https://sitio.cl/blog".
function normalizeUrl(input: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

async function validClientId(raw: string): Promise<string | null> {
  if (!raw) return null;
  const c = await prisma.client.findFirst({ where: { id: raw, isActive: true }, select: { id: true } });
  return c?.id ?? null;
}

export async function createMonitoredSite(formData: FormData) {
  const user = await requireManager();
  const name = str(formData.get("name"), 120);
  const url = normalizeUrl(str(formData.get("url"), 300));
  const back = (e: string) => `/monitor/nuevo?error=${e}`;
  if (!isMonitorConfigured()) redirect(back("config"));
  if (!name) redirect(back("nombre"));
  if (!url) redirect(back("url"));
  const duplicate = await prisma.monitoredSite.findFirst({ where: { url, archivedAt: null }, select: { id: true } });
  if (duplicate) redirect(back("duplicado"));

  const site = await prisma.monitoredSite.create({
    data: {
      publicId: newPublicId(),
      secretEnc: encryptSecret(newSiteSecret()),
      name,
      url,
      clientId: await validClientId(str(formData.get("clientId"), 40)),
      hosting: str(formData.get("hosting"), 80) || null,
      notes: str(formData.get("notes"), 1000) || null,
      createdById: user.id,
    },
  });
  await audit(user, "monitor_site_created", `siteId=${site.id}, url=${url}`);
  revalidatePath("/monitor");
  redirect(`/monitor/${site.id}?nuevo=1`);
}

export async function updateMonitoredSite(formData: FormData) {
  const user = await requireManager();
  const id = str(formData.get("id"), 40);
  const name = str(formData.get("name"), 120);
  const url = normalizeUrl(str(formData.get("url"), 300));
  const back = (e: string) => `/monitor/${id}/editar?error=${e}`;
  const site = await prisma.monitoredSite.findUnique({ where: { id }, select: { id: true } });
  if (!site) redirect("/monitor");
  if (!name) redirect(back("nombre"));
  if (!url) redirect(back("url"));

  await prisma.monitoredSite.update({
    where: { id },
    data: {
      name,
      url,
      clientId: await validClientId(str(formData.get("clientId"), 40)),
      hosting: str(formData.get("hosting"), 80) || null,
      notes: str(formData.get("notes"), 1000) || null,
      monitoringEnabled: formData.get("monitoringEnabled") === "on",
    },
  });
  await audit(user, "monitor_site_updated", `siteId=${id}`);
  revalidatePath("/monitor");
  redirect(`/monitor/${id}`);
}

// Baja: deja de aceptar reportes y el secreto se reemplaza por uno nuevo
// que nadie conoce (revoca el del wp-config). El historial se conserva
// archivado; borrarlo es un paso aparte y explícito.
export async function archiveMonitoredSite(formData: FormData) {
  const user = await requireManager();
  const id = str(formData.get("id"), 40);
  await prisma.monitoredSite.update({
    where: { id },
    data: { archivedAt: new Date(), monitoringEnabled: false, secretEnc: encryptSecret(newSiteSecret()), secretRotatedAt: new Date() },
  });
  await audit(user, "monitor_site_archived", `siteId=${id}`);
  revalidatePath("/monitor");
  redirect("/monitor?estado=baja");
}

export async function restoreMonitoredSite(formData: FormData) {
  const user = await requireManager();
  const id = str(formData.get("id"), 40);
  // Vuelve con un secreto nuevo: hay que pegar el bloque otra vez.
  await prisma.monitoredSite.update({
    where: { id },
    data: { archivedAt: null, monitoringEnabled: true, secretEnc: encryptSecret(newSiteSecret()), secretRotatedAt: new Date(), lastSignedAt: null },
  });
  await audit(user, "monitor_site_restored", `siteId=${id}`);
  revalidatePath("/monitor");
  redirect(`/monitor/${id}?nuevo=1`);
}

export async function deleteMonitoredSite(formData: FormData) {
  const user = await requireManager();
  const id = str(formData.get("id"), 40);
  const confirm = str(formData.get("confirm"), 120);
  const site = await prisma.monitoredSite.findUnique({ where: { id }, select: { name: true, archivedAt: true } });
  if (!site || !site.archivedAt) redirect("/monitor");
  if (confirm !== site.name) redirect(`/monitor/${id}?error=confirmar`);
  await prisma.monitoredSite.delete({ where: { id } });
  await audit(user, "monitor_site_deleted", `siteId=${id}, name=${site.name}`);
  revalidatePath("/monitor");
  redirect("/monitor?estado=baja");
}

export type ConfigResult = { ok: true; block: string; rotatedAt: string } | { ok: false; error: string };

export async function revealWpConfig(siteId: string): Promise<ConfigResult> {
  const user = await requireManager();
  const site = await prisma.monitoredSite.findUnique({
    where: { id: String(siteId) },
    select: { id: true, publicId: true, secretEnc: true, archivedAt: true, secretRotatedAt: true },
  });
  if (!site || site.archivedAt) return { ok: false, error: "Sitio no encontrado o dado de baja." };
  const secret = decryptSecret(site.secretEnc);
  if (!secret) {
    return { ok: false, error: "No se pudo descifrar el secreto (¿cambió MONITOR_ENCRYPTION_KEY?). Rota el secreto para generar uno nuevo." };
  }
  await audit(user, "monitor_secret_viewed", `siteId=${site.id}`);
  return { ok: true, block: wpConfigBlock(site.publicId, secret, ingestEndpoint()), rotatedAt: site.secretRotatedAt.toISOString() };
}

export async function rotateSiteSecret(siteId: string): Promise<ConfigResult> {
  const user = await requireManager();
  const site = await prisma.monitoredSite.findUnique({ where: { id: String(siteId) }, select: { id: true, publicId: true, archivedAt: true } });
  if (!site || site.archivedAt) return { ok: false, error: "Sitio no encontrado o dado de baja." };
  const secret = newSiteSecret();
  const now = new Date();
  await prisma.monitoredSite.update({
    where: { id: site.id },
    data: { secretEnc: encryptSecret(secret), secretRotatedAt: now, lastSignedAt: null },
  });
  await audit(user, "monitor_secret_rotated", `siteId=${site.id}`);
  revalidatePath(`/monitor/${site.id}`);
  return { ok: true, block: wpConfigBlock(site.publicId, secret, ingestEndpoint()), rotatedAt: now.toISOString() };
}

// Ignorar exige una justificación escrita (sección 9): sin esto el panel
// se llena de falsos positivos que nadie puede silenciar.
export async function ignoreFinding(formData: FormData) {
  const user = await requireManager();
  const id = str(formData.get("findingId"), 40);
  const reason = str(formData.get("reason"), 500);
  const finding = await prisma.monitorFinding.findUnique({ where: { id }, select: { id: true, siteId: true, key: true } });
  if (!finding) redirect("/monitor");
  if (reason.length < 10) redirect(`/monitor/${finding.siteId}?error=motivo#hallazgos`);
  await prisma.monitorFinding.update({
    where: { id },
    data: { status: "ignored", ignoredReason: reason, ignoredById: user.id, ignoredAt: new Date() },
  });
  await audit(user, "monitor_finding_ignored", `siteId=${finding.siteId}, key=${finding.key}, motivo=${reason}`);
  await evaluateSites([finding.siteId]);
  revalidatePath(`/monitor/${finding.siteId}`);
  redirect(`/monitor/${finding.siteId}#hallazgos`);
}

export async function reopenFinding(formData: FormData) {
  const user = await requireManager();
  const id = str(formData.get("findingId"), 40);
  const finding = await prisma.monitorFinding.findUnique({ where: { id }, select: { id: true, siteId: true, key: true, status: true } });
  if (!finding || finding.status !== "ignored") redirect("/monitor");
  await prisma.monitorFinding.update({
    where: { id },
    data: { status: "open", ignoredReason: null, ignoredById: null, ignoredAt: null },
  });
  await audit(user, "monitor_finding_reopened", `siteId=${finding.siteId}, key=${finding.key}`);
  await evaluateSites([finding.siteId]);
  revalidatePath(`/monitor/${finding.siteId}`);
  redirect(`/monitor/${finding.siteId}#hallazgos`);
}
