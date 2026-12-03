import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { Sidebar } from "@/components/Nav";
import { avatarSrc } from "@/components/ui";
import { AiAssistant } from "@/components/AiAssistant";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "CLIENTE") redirect("/portal");
  if (user.mustChangePassword) redirect("/cambiar-clave");
  return (
    <div className="flex min-h-screen flex-col md:h-screen md:flex-row">
      <Sidebar
        user={{
          name: user.name,
          email: user.email,
          color: user.color,
          photo: avatarSrc(user),
          roleCodes: user.roleCodes,
          roleNames: user.roleNames,
          capabilities: user.capabilities,
        }}
      />
      {/* relative en main y en el panel con scroll de cada página: así un
          absolute/sr-only sin padre posicionado queda dentro de su panel y no
          agranda el documento (segunda barra de scroll y franja en blanco al
          darle foco). */}
      <main className="relative flex-1 overflow-y-auto md:h-screen">{children}</main>
      <AiAssistant />
    </div>
  );
}
