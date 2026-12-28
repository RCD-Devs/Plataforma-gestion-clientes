import { splitLinks } from "@/lib/linkify";

// Texto plano con sus enlaces clickeables. Conserva los saltos de línea si el
// contenedor usa whitespace-pre-wrap.
export function LinkedText({ text }: { text: string }) {
  return splitLinks(text).map((part, i) =>
    part.href ? (
      <a
        key={i}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[#08a89f] underline [overflow-wrap:anywhere] hover:text-[#065f5a]"
      >
        {part.text}
      </a>
    ) : (
      part.text
    ),
  );
}
