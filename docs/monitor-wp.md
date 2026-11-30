# Monitor WP

Inventario técnico y de seguridad de los sitios WordPress que administramos.
Especificación: `monitor-wp-rcd-spec.md`. Guía operativa para el equipo:
`/monitor/guia` dentro de RGC.

## Piezas

| Pieza | Dónde | Qué hace |
|---|---|---|
| Plugin "Monitor WP RCD" | `wordpress-plugin/rcd-monitor/` | Recolecta el inventario y lo envía firmado una vez al día. Solo lectura. |
| Ingesta | `app/api/monitor/ingest/route.ts` | Valida firma, ventana de tiempo, anti-replay, rate limit y esquema; guarda. |
| Motor de cruce | `lib/monitor/evaluate.ts`, `lib/monitor/store.ts` | Vulnerabilidades, fin de soporte, abandono, configuración y score. |
| Feed | `.github/workflows/monitor-feed.yml` → `scripts/monitor-feed-sync.mjs` → `app/api/monitor/feed` | Wordfence + wordpress.org + endoflife.date, procesado en GitHub. |
| Vistas | `app/(app)/monitor/` | Listado, ficha, alta/edición, guía. Permisos `monitor.view` / `monitor.manage`. |
| Descarga del plugin | `app/api/monitor/plugin/route.ts` | Arma el .zip al vuelo desde el repo (`lib/monitor/zip.ts`). |

## Flujo

```
Sitio WP ──(POST firmado HMAC, 1×día)──▶ /api/monitor/ingest ──▶ BD (snapshot + inventario)
                                                                     │
GitHub Action (diaria) ──slugs──▶ /api/monitor/feed/slugs            ▼
   │ descarga Wordfence (completo), wordpress.org, endoflife.date   evaluateSites()
   └──(lotes, Bearer MONITOR_FEED_TOKEN)──▶ /api/monitor/feed ──▶ evaluateAllSites()
```

- **Push, no pull:** el plugin no expone endpoints ni acepta órdenes.
- **El cruce es en RGC:** el sitio solo reporta versiones; un sitio
  comprometido no puede declararse "limpio".

## Seguridad

- **Firma:** `X-RCD-Signature = hex(HMAC-SHA256(secret, "<timestamp>.<body>"))`,
  con `X-RCD-Site` (id público) y `X-RCD-Timestamp` (epoch s). Ventana de ±5
  min; timestamps menores o iguales al último aceptado se rechazan (replay).
- **Respuestas indistinguibles:** sitio inexistente, firma inválida y sitio
  dado de baja responden igual (401 `unauthorized`), con el mismo costo de
  tiempo. Los errores específicos (`timestamp_out_of_window`, `replayed`,
  `invalid_payload`) solo aparecen después de una firma válida.
- **Secretos:** uno por sitio, en el `wp-config.php` del sitio (nunca en su
  BD). En RGC se guardan cifrados con AES-256-GCM (`MONITOR_ENCRYPTION_KEY`).
  Un hash no sirve para esto: verificar un HMAC requiere el secreto original.
  Ver o rotar el secreto queda en `AuditLog` (`monitor_secret_viewed`,
  `monitor_secret_rotated`), igual que abrir una ficha (`monitor_site_viewed`).
- **Payload no confiable:** zod con largos máximos, sin caracteres de control,
  slugs sin `/` ni `\`, máximo 500 plugins y 1 MB; React escapa al renderizar
  (no usar `dangerouslySetInnerHTML` con estos datos). Los links de referencia
  solo se aceptan `https://` y se abren con `rel="noopener noreferrer nofollow"`.
- **Repo público:** el workflow solo imprime totales. No agregar pasos que
  impriman slugs, sitios o hallazgos.
- **Sin exportación:** no hay botón de exportar. Es deliberado (sección 10 de la
  especificación).

## Configuración

| Variable | Dónde | Cómo generarla |
|---|---|---|
| `MONITOR_ENCRYPTION_KEY` | Vercel | `openssl rand -base64 32` — guardar copia en el gestor de contraseñas |
| `MONITOR_FEED_TOKEN` | Vercel + secreto del repo en GitHub | `openssl rand -hex 32` |
| `MONITOR_RGC_URL` | secreto del repo en GitHub | URL pública de RGC, sin barra final |
| `WORDFENCE_API_KEY` | secreto del repo en GitHub | Cuenta gratuita en wordfence.com → Wordfence Intelligence API |
| `NEXT_PUBLIC_APP_URL` | Vercel (ya existe) | Se usa para armar `RCD_MONITOR_ENDPOINT` en el bloque de wp-config |

El feed v3 de Wordfence **exige API key** (devuelve 401 sin ella; verificado
el 30-11-2026). La especificación original decía que era abierto.

Probar la Action a mano: GitHub → Actions → "Monitor WP — sincronizar feed" →
Run workflow. En local, sin enviar nada a RGC:

```bash
DRY_RUN_PLUGINS=elementor,woocommerce WORDFENCE_API_KEY=... node scripts/monitor-feed-sync.mjs --dry-run
# sin API key, para probar solo wordpress.org y endoflife.date:
DRY_RUN_PLUGINS=elementor node scripts/monitor-feed-sync.mjs --dry-run --skip-wordfence
```

**Rotar `MONITOR_ENCRYPTION_KEY`** invalida todos los secretos guardados: hay
que rotar el secreto de cada sitio y pegar el bloque nuevo. Para una rotación
sin corte habría que soportar dos claves (`v1`/`v2`, el prefijo ya existe en
`lib/monitor/crypto.ts`); no está implementado.

## Reglas del motor

- Vulnerabilidad: la versión instalada cae en algún rango afectado. Severidad
  según CVSS; si el plugin/theme está inactivo baja un nivel (sigue siendo
  explotable). Theme hijo activo ⇒ su padre cuenta como activo. Sin parche ⇒
  se indica explícitamente.
- PHP sin soporte de seguridad: crítico. Sin soporte activo: bajo. Vence en
  menos de 90 días: medio. MySQL/MariaDB sin soporte: alto.
- WordPress: 2 o más versiones menores atrás: alto; 1 o un parche pendiente: medio.
- Plugin/theme retirado del repositorio: crítico. Sin actualizar más de 12
  meses: medio; más de 24: crítico. "Tested up to" 3 o más menores atrás: bajo.
- Configuración: ver `configFindings()`.
- Score: 100 − (vulnerabilidades ≤40 + soporte ≤25 + updates ≤20 + configuración ≤15).
  Un crítico abierto pinta el sitio de rojo aunque el score sea alto.
- Hallazgos: se abren, se resuelven solos cuando desaparecen (`resolvedAt` mide
  el tiempo de respuesta) y se ignoran solo con motivo escrito.
- Retención: snapshots diarios 90 días, luego uno por semana; timeline 1 año.

## Plugin

- PHP 7.4+, WordPress 5.0+, sin dependencias. `Update URI` en el encabezado:
  WordPress.org nunca lo "actualiza" con un plugin ajeno de igual slug, y deja
  el enganche para un servidor de actualizaciones propio (fase 2).
- Empaquetar: `npm run monitor:plugin` → `dist/rcd-monitor-<versión>.zip`
  (verifica que versión de encabezado, constante y readme coincidan). Al
  publicar una versión nueva, subir las tres.
- WP-CLI: `wp rcd-monitor send|status|preview`.

## Pendiente / fuera de alcance v1

- Alertas por correo (decidido: no por ahora).
- Servidor de actualizaciones del plugin.
- Tabla de alias de slugs para problemas de matching.
- Patchstack como segunda fuente.
- Actualización remota: **no** sin un diseño de seguridad propio (sección 10).
