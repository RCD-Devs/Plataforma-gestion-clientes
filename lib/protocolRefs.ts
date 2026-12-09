import { prisma } from "@/lib/db";

/** De los códigos referidos, los de protocolos vigentes (los únicos que se enlazan). */
export async function vigenteCodes(refs: (string | null)[]): Promise<Set<string>> {
  const codes = [...new Set(refs.filter((r): r is string => !!r))];
  if (codes.length === 0) return new Set();
  const rows = await prisma.protocol.findMany({ where: { code: { in: codes }, status: "VIGENTE" }, select: { code: true } });
  return new Set(rows.map((r) => r.code));
}
