// Parte un texto en tramos y marca los que son enlaces (http(s):// o www.).
// Solo esos esquemas: javascript:, data:, etc. nunca llegan a un href.
export function splitLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(/(?<![\w@./-])(?:https?:\/\/|www\.)[^\s<>"]+/gi)) {
    let url = m[0];
    // La puntuación final es de la frase, no del enlace; un ")" solo se deja
    // si cierra uno abierto dentro del propio enlace.
    while (/[.,;:!?'»”*\]]$/.test(url) || (url.endsWith(")") && url.split(")").length > url.split("(").length)) {
      url = url.slice(0, -1);
    }
    if (!/^(https?:\/\/|www\.)[^\s]/i.test(url)) continue;
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: url, href: /^www\./i.test(url) ? `https://${url}` : url });
    last = m.index + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
