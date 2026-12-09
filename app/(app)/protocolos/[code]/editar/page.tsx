import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { hasAccess } from "@/lib/permissions";
import { DraftEditor } from "@/components/protocols/DraftEditor";

export const dynamic = "force-dynamic";

export default async function EditarProtocoloPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasAccess(user.capabilities, "protocols.manage")) redirect(`/protocolos/${code}`);

  const protocol = await prisma.protocol.findUnique({
    where: { code: decodeURIComponent(code).toUpperCase() },
    include: {
      versions: {
        where: { publishedAt: null },
        include: { items: { orderBy: { sortOrder: "asc" } } },
      },
      _count: { select: { versions: true } },
    },
  });
  if (!protocol) notFound();
  const draft = protocol.versions[0];
  // Sin borrador abierto: se abre desde la ficha («Editar»), que copia la versión vigente.
  if (!draft) redirect(`/protocolos/${protocol.code}`);
  const roles = await prisma.role.findMany({
    where: { archivedAt: null },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-[#e4e8ec] bg-white px-6 py-3">
        <Link href={`/protocolos/${protocol.code}`} className="text-xs text-[#6b7280] hover:underline">
          ← {protocol.code}
        </Link>
        <h1 className="font-brand text-base font-semibold">
          Borrador de la versión {draft.version} · {protocol.title}
        </h1>
        <p className="text-xs text-[#5d6b77]">
          Las corridas que ya empezaron siguen con su versión; la nueva se usa en las corridas que empiecen después de
          publicarla.
        </p>
      </header>
      <div className="flex-1 overflow-y-auto p-6">
        <DraftEditor
          versionId={draft.id}
          version={draft.version}
          body={draft.body}
          changelog={draft.changelog}
          securityChange={draft.securityChange}
          items={draft.items}
          roles={roles}
          canDiscard={protocol._count.versions > 1}
        />
      </div>
    </div>
  );
}
