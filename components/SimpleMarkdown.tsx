import type { ReactNode } from "react";

// Formato mínimo para el texto de los protocolos (el de docs/protocolos.md):
// párrafos, viñetas «- », citas «> », títulos «#####», tablas «| … |»,
// **negrita** y `código`. No interpreta HTML: todo sale como texto.
// ponytail: sin listas anidadas ni enlaces; agregar si un protocolo los necesita.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
      <code key={i} className="rounded bg-[#f3f4f6] px-1 text-[0.9em]">
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

export function SimpleMarkdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const key = blocks.length;
    if (/^#{1,6} /.test(line)) {
      blocks.push(
        <h4 key={key} className="mt-4 text-sm font-semibold">
          {inline(line.replace(/^#+ /, ""))}
        </h4>,
      );
      i++;
    } else if (line.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        if (!/^\|[\s:-]+\|/.test(lines[i]) || /[a-z0-9]/i.test(lines[i])) rows.push(cells(lines[i]));
        i++;
      }
      blocks.push(
        <div key={key} className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-[#eef0f2]">
                  {r.map((c, ci) => {
                    const Cell = ri === 0 ? "th" : "td";
                    return (
                      <Cell key={ci} className="px-2 py-1 align-top">
                        {inline(c)}
                      </Cell>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (/^\s*[-*] /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && (/^\s*[-*] /.test(lines[i]) || /^\s{2,}\S/.test(lines[i]))) {
        if (/^\s*[-*] /.test(lines[i])) items.push(lines[i].replace(/^\s*[-*] /, ""));
        else items[items.length - 1] += " " + lines[i].trim();
        i++;
      }
      blocks.push(
        <ul key={key} className="list-disc space-y-1 pl-5">
          {items.map((it, ii) => (
            <li key={ii}>{inline(it)}</li>
          ))}
        </ul>,
      );
    } else if (line.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) quote.push(lines[i++].replace(/^>\s?/, ""));
      blocks.push(
        <blockquote key={key} className="border-l-2 border-[#0bdbcf] pl-3 text-[#5d6b77]">
          {inline(quote.join(" "))}
        </blockquote>,
      );
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6} |\||\s*[-*] |>)/.test(lines[i])) para.push(lines[i++].trim());
      blocks.push(<p key={key}>{inline(para.join(" "))}</p>);
    }
  }
  return <div className="space-y-3 text-sm leading-relaxed text-[#374151]">{blocks}</div>;
}
