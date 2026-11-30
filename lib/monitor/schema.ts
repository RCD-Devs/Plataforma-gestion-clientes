import { z } from "zod";

// Esquema del reporte que envía el plugin (schema 1). El payload es DATO
// NO CONFIABLE: viene de un sitio que podría estar comprometido. Se
// valida tipo y largo de todo antes de persistir, nada se interpreta como
// ruta ni instrucción, y la UI escapa al renderizar (React lo hace solo;
// nunca usar dangerouslySetInnerHTML con estos datos).

// Sin caracteres de control (incluye saltos de línea) en ningún texto.
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), "caracteres de control");

const slug = text(190).refine((s) => s.length > 0 && !/[\\/]/.test(s) && s !== "." && s !== "..", "slug inválido");
const version = text(64);
const optVersion = version.nullable().optional().transform((v) => v || null);
const isoDate = text(40).refine((s) => !Number.isNaN(Date.parse(s)), "fecha inválida");

const source = z.enum(["repo", "external", "unknown"]).catch("unknown");

const plugin = z.object({
  slug,
  name: text(200),
  version,
  active: z.boolean(),
  network_active: z.boolean().optional().default(false),
  must_use: z.boolean().optional().default(false),
  auto_update: z.boolean().optional().default(false),
  source,
  update: optVersion,
  tested: optVersion,
});

const theme = z.object({
  slug,
  name: text(200),
  version,
  active: z.boolean(),
  parent: slug.nullable().optional().transform((v) => v || null),
  auto_update: z.boolean().optional().default(false),
  source,
  update: optVersion,
});

export const reportSchema = z.object({
  schema: z.literal(1),
  plugin_version: version,
  collected_at: isoDate,
  site: z.object({
    url: text(300),
    home: text(300),
    name: text(200),
    multisite: z.boolean(),
    locale: text(20).optional().default(""),
    environment_type: text(20).optional().default("production"),
  }),
  core: z.object({
    version,
    update: optVersion,
    db_version: z.number().int().nonnegative().nullable(),
    db_version_expected: z.number().int().nonnegative().nullable(),
  }),
  server: z.object({
    php: version,
    db_version: text(100).nullable(),
    db_server: text(200).nullable(),
    software: text(200).nullable(),
    memory_limit: text(20).nullable(),
    wp_memory_limit: text(20).nullable(),
    max_execution_time: z.number().int().nullable(),
    upload_max_filesize: text(20).nullable(),
    post_max_size: text(20).nullable(),
    timezone: text(64).nullable(),
    server_time: isoDate.nullable(),
  }),
  plugins: z.array(plugin).max(500),
  themes: z.array(theme).max(200),
  config: z.object({
    wp_debug: z.boolean(),
    wp_debug_display: z.boolean(),
    wp_debug_log: z.boolean(),
    disallow_file_edit: z.boolean(),
    disallow_file_mods: z.boolean(),
    admin_username_exists: z.boolean(),
    admin_count: z.number().int().nonnegative(),
    users_can_register: z.boolean(),
    default_role: text(64).nullable(),
    xmlrpc_enabled: z.boolean(),
    blog_public: z.boolean(),
    disable_wp_cron: z.boolean(),
    https: z.boolean(),
    force_ssl_admin: z.boolean(),
    ssl: z.object({
      checked: z.boolean(),
      valid_to: isoDate.nullable(),
      issuer: text(200).nullable().optional().default(null),
      error: text(300).nullable(),
    }),
  }),
  delivery: z
    .object({
      failed_attempts: z.number().int().nonnegative(),
      last_error: text(300).nullable(),
      last_success_at: isoDate.nullable(),
    })
    .optional()
    .default({ failed_attempts: 0, last_error: null, last_success_at: null }),
});

export type Report = z.infer<typeof reportSchema>;

export type ParseResult = { ok: true; report: Report } | { ok: false; field: string; message: string };

export function parseReport(input: unknown): ParseResult {
  const r = reportSchema.safeParse(input);
  if (r.success) return { ok: true, report: r.data };
  const issue = r.error.issues[0];
  return {
    ok: false,
    field: issue?.path.map(String).join(".") || "(raíz)",
    message: issue?.message ?? "inválido",
  };
}

// Lo que se guarda como "environment" del sitio (entorno + configuración).
export function environmentOf(r: Report) {
  return {
    site: r.site,
    core: r.core,
    server: r.server,
    config: r.config,
    delivery: r.delivery,
  };
}
export type SiteEnvironment = ReturnType<typeof environmentOf>;
