import { describe, expect, it } from "vitest";
import { splitLinks } from "./linkify";

const hrefs = (t: string) => splitLinks(t).flatMap((p) => p.href ?? []);

describe("splitLinks", () => {
  it("encuentra los enlaces sin perder nada del texto", () => {
    const t = "Ver https://a.cl/x?b=1&c=2#d, y (www.b.cl).\nFin https://es.wikipedia.org/wiki/Sol_(estrella)";
    expect(hrefs(t)).toEqual(["https://a.cl/x?b=1&c=2#d", "https://www.b.cl", "https://es.wikipedia.org/wiki/Sol_(estrella)"]);
    expect(splitLinks(t).map((p) => p.text).join("")).toBe(t);
  });
  it("no enlaza correos, otros esquemas ni prefijos sueltos", () => {
    expect(hrefs("x@www.y.cl javascript:alert(1) data:text/html,x https:// www. nada")).toEqual([]);
  });
});
