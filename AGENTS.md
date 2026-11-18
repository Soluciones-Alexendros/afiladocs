# AGENTS.md

### Propósito de este documento

- **Objetivos:** Fijar el contrato operativo para agentes de código y el rol
  Mantenedor: fuentes de verdad, reglas absolutas, autonomía, comandos y
  Definition of Done.
- **Estructura:** Destinatarios → fuentes de verdad → hechos de producto →
  unidad de trabajo → autonomía → stack y comandos → reglas absolutas →
  patrones → arquitectura → operación (crons, emails, env) → Definition of Done.
- **Contenido a integrar según contexto:** Adapta layout, scripts pnpm y
  umbrales de cobertura de este SaaS. No copies un `AGENTS.md` de sitio
  estático ni de una CLI. No reescribas checkout, webhooks ni RLS sin ADR.
  No toques `SUPPORT.md` ni los runbooks vivos salvo para enlazarlos.

**Destinatarios:** agentes de código y el rol Mantenedor que trabajen en este
repositorio.
**Propósito:** contrato operativo. Homogeneizamos **nombres y contratos**, no
el lenguaje ni la UI del producto.

## Fuentes de verdad (orden)

1. [README.md](./README.md) — qué es Afiladocs y cómo arrancarlo
2. Este archivo — contrato operativo y reglas absolutas
3. [ARCHITECTURE.md](./ARCHITECTURE.md)
4. [docs/architecture/decisions/](./docs/architecture/decisions/) — ADRs; el
   stub [`DECISIONS.md`](./DECISIONS.md) apunta aquí
5. [docs/README.md](./docs/README.md) — índice único de documentación operativa
   (UI_GUIDE, ROUTES_MAP, CRON_JOBS, PORTAL_CLIENTE, BACKOFFICE_OPS) y runbooks
6. [CONTRIBUTING.md](./CONTRIBUTING.md)
7. [SECURITY.md](./SECURITY.md)
8. [SUPPORT.md](./SUPPORT.md) y [docs/runbooks/](./docs/runbooks/) — incidentes

No reinventes requisitos. Si falta ancla, paras y preguntas.

## Hechos de producto

- SaaS B2C de plantillas legales rellenables (Valencia): Next.js App Router,
  TypeScript strict, Tailwind v4, Prisma 7, Stripe, Supabase, DocuSeal,
  Verifactu, Resend.
- Catálogo en tabla Prisma `products` (no en whitelist de env vars).
- Checkout Stripe → Verifactu → DocuSeal → descarga firmada en `/portal`.
- Deploy en Vercel (`cdg1`). Supabase canónico = Vercel Marketplace Free.
- DocuSeal es el único firmante. No reintroducir Documenso.

## Unidad de trabajo

```
Objetivo: <resultado verificable>
Traza: <ADR / issue / ruta>
Alcance: <archivos>
Exclusiones: <qué no harás>
Pruebas: pnpm test / pnpm run smoke / pnpm run test:e2e
Criterio de cierre: CI quality + test + build + smoke verdes
```

Una sesión = una unidad cohesiva. PR pequeño. Mensajes al humano y commits en
español (Conventional Commits). Al abrir PRs desde el flujo de commit,
crearlos como **draft**.

## Autonomía

**Puedes sin preguntar**

- Tests que fijan comportamiento ya aceptado
- Corregir lint/typecheck causados por tu cambio
- Docs de guía/runbook en español
- Refactors locales que no cambien rutas públicas ni el contrato de pago/firma

**Requiere confirmación**

- Cambiar `delivery_mode`, webhooks, RLS o CSP → ADR previo
- Dependencia runtime nueva
- Tocar `STRIPE_*`, `DOCUSEAL_*`, `CRON_SECRET` o secretos `NEXT_PUBLIC_*`
- Reescribir `SUPPORT.md` o un runbook vivo sin necesidad operativa

## Stack y comandos

- Node 24 (`.nvmrc`), pnpm 11 (`packageManager`), TypeScript strict, Next.js 16
  (App Router, Turbopack en `dev`), React 19, Tailwind v4, Vitest, Playwright
- Coverage documentado ≥ 70 % statements en `src/lib/stripe/`,
  `src/lib/orders/`, `src/lib/verifactu/`, `src/lib/signing/`,
  `src/app/api/**` — mínimo de flota ≥ 70 %; no se baja el gate

```bash
pnpm install
pnpm run typecheck && pnpm run lint && pnpm run check:env
pnpm run test:coverage
pnpm run build && pnpm run smoke
pnpm run validate        # gate completo local: check:env → typecheck → lint → coverage → build → smoke
```

CI principal (`.github/workflows/ci.yml`): jobs `quality`, `test`, `build`,
`smoke`. El job de producto `security` (actionlint + zizmor) no se renombra.
`post-merge.yml` se conserva aparte.

## Reglas absolutas

- NUNCA expongas `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DOCUSEAL_*`,
  `RESEND_API_KEY` ni `CRON_SECRET` al cliente. Solo server-side.
- NUNCA uses variables `NEXT_PUBLIC_*` para claves privadas.
- NUNCA elimines validación Zod de API routes ni Server Actions; nunca
  validación manual ad-hoc.
- NUNCA uses `any` ni `@ts-ignore` sin justificación + enlace a issue. Strict
  mode activo.
- SIEMPRE valida `rgpd_accepted === true` server-side (Zod `z.literal(true)`)
  antes de procesar datos personales.
- SIEMPRE usa `next/image` para imágenes (regla ESLint activa; no `<img>`).
- NUNCA modifiques `.env.local` — solo lee las variables existentes.
- Antes de cerrar una tarea: `pnpm run typecheck && pnpm run lint &&
pnpm run test:coverage && pnpm run build`.
- Componentes client-side llevan `"use client"` explícito en la primera línea;
  los server components (RSC por defecto) NO llevan directiva.
- Las variables de entorno se centralizan en [`src/lib/env.ts`](src/lib/env.ts)
  con lazy getters (evita fallos en build time). Nunca `process.env` directo en
  handlers.
- SDKs de terceros (Stripe, Resend, DocuSeal, Verifactu) se instancian **lazy**
  dentro de funciones, nunca a nivel de módulo.
- DocuSeal es el único firmante ([`src/lib/signing/`](src/lib/signing/));
  Documenso está descartado y no se reintroduce.

## Patrones establecidos

- **Env vars**: importar `serverEnv` / `publicEnv` desde `@/lib/env`.
- **Rutas**: portal siempre bajo `/portal/*`, ops bajo `/ops/*`; nunca rutas sin
  prefijo para datos autenticados.
- **Imports**: alias `@/` → `src/`.
- **Estilos**: Tailwind utility classes + CSS variables en `globals.css`; `cn()`
  para composición condicional; primitivas shadcn/ui en `src/components/ui/` no
  se modifican a mano.
- **Toast**: `sonner` → `toast.success()` / `toast.error()` (bottom-right, 5 s).
- **Validación**: Zod en toda API route y Server Action.
- **Structured logging**: `logEvent.info|warn|error(event, data)`
  ([`src/lib/log/structured.ts`](src/lib/log/structured.ts)) emite
  `{event, ...data, ts}` en JSON. `event` en kebab-case; nunca secretos ni PII
  completa.
- **Webhooks Stripe**: SIEMPRE `stripe.webhooks.constructEventAsync()`
  (serverless-safe), nunca `constructEvent`.
- **Idempotencia**: el despacho post-pago se protege por estado del pedido
  (`DISPATCHABLE_STATUSES` en
  [`src/lib/orders/stripe-webhook-side-effects.ts`](src/lib/orders/stripe-webhook-side-effects.ts));
  reprocesar el mismo evento no duplica efectos.
- **`output: 'standalone'` eliminado** — rompe el deploy en Vercel.

## Arquitectura de directorios

```text
src/app/
  (auth)/          login, registro, recuperar password
  (marketing)/     home, tienda, servicios, revisiones, suscripciones, legal, pago-exitoso, producto/[slug]
  api/             checkout, contact, health, cron/*, webhooks/{stripe,docuseal,n8n-alerts}
  ops/             backoffice (roles admin, ops): pedidos, pedido/[id], alertas, auditoria, KPIs
  portal/          portal cliente autenticado: pedidos, pedido/[id], suscripciones, cuenta, facturas
  sitemap.ts       dinámico: index con afiladocs.com, noindex en previews
  robots.ts        Allow en producción, Disallow en previews sin dominio propio
src/components/    ui/ (shadcn), marketing/, portal/, ops/, Header, Footer, CookieBanner, JsonLd
src/hooks/         useCart, useContactForm, use-mobile
src/lib/           env, auth, catalog, orders, signing, stripe, verifactu, supabase/,
                   email/send, storage, rate-limit, csrf, log/structured, alerts, reports, cron-auth
src/emails/        plantillas React Email
src/types/         tipos compartidos + database.types.ts
prisma/            schema.prisma + migrations
supabase/          SQL manual (RLS, índices, Storage buckets)
docs/              docs operativos, architecture/, guides/, guias/, runbooks/
.github/           ci.yml, post-merge.yml, pull_request_template.md, ISSUE_TEMPLATE/
```

### Autenticación y roles

- Supabase Auth + middleware de sesión
  ([`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts)).
- `requireAuth()` redirige a `/login`; `requireRole(['admin','ops'])` redirige a
  `/portal` si el rol no coincide ([`src/lib/auth.ts`](src/lib/auth.ts)).
- Tabla `profiles` extiende `auth.users` (`full_name`, `company_name`, `nif`,
  `phone`, `role`). Roles: `client` (default), `ops`, `admin`.

### Base de datos (Prisma 7 + Supabase PostgreSQL)

- `@prisma/adapter-pg` (engine JS puro, serverless-safe, sin binario nativo).
- `DATABASE_URL` → Supavisor pooler puerto 6543 (runtime);
  `DIRECT_URL` → puerto 5432 (migraciones).
- Modelos: `profiles`, `orders`, `documents`, `audit_log`, `monitor_alerts`,
  `products`, `product_packs`, `subscriptions`.
- `npx prisma generate` tras cambiar el schema (también corre en `postinstall`).

### Flujo de pago

1. Cliente añade producto → `useCart` → `POST /api/checkout` →
   `stripe.checkout.sessions.create`.
2. Stripe redirige a `/pago-exitoso`.
3. `POST /api/webhooks/stripe` (firma verificada) → `checkout.session.completed`:
   `orders.status = 'processing'`, Verifactu `createInvoice()`
   (`orders.invoice_id` / `invoice_pdf`), email de confirmación vía Resend.
4. `fulfillOrderFromSession` despacha por `delivery_mode`
   (`fill_and_sign`, `fill_only`, `download_after_payment`, `human_review`).
5. `POST /api/webhooks/docuseal` (HMAC-SHA256 con `DOCUSEAL_WEBHOOK_SECRET`,
   `timingSafeEqual`): descarga el PDF firmado a Storage, calcula
   `hash_sha256_signed`, email `document-ready` con URL firmada de 1 h,
   `revalidateTag('orders')`.
6. Cliente descarga desde `/portal/pedido/[id]`.

### API y rate limiting

`src/lib/rate-limit.ts` (Upstash Redis, sliding window; sin Redis el limiter es
`null` y no limita):

- `/api/checkout` → 10 req/min por IP
- `/api/contact` → 5 req/10 min
- `/api/cron/*` → 5 req/min (además del `Authorization: Bearer ${CRON_SECRET}`)

CSP se emite desde el middleware con nonce por request (sin `unsafe-inline`).
Cookie consent en localStorage (`afiladocs-cookie-consent`), no en cookie.

## Cron jobs (Vercel Cron)

Declarados en [`vercel.json`](vercel.json) (`crons` + `functions` con
`maxDuration`). Autenticados con `Authorization: Bearer ${CRON_SECRET}` +
rate-limit; todos idempotentes y solo activos en producción.

| Path                                 | Schedule (UTC) | Propósito                                     | maxDuration |
| ------------------------------------ | -------------- | --------------------------------------------- | ----------- |
| `/api/cron/cleanup-expired-sessions` | `0 3 * * *`    | Soft-delete pedidos `intake_pending` > 90 d   | 60 s        |
| `/api/cron/subscription-reminders`   | `0 9 * * 1`    | Emails de renovación de suscripciones > 25 d  | 60 s        |
| `/api/cron/intake-reminders`         | `0 10 * * *`   | Recordatorio de intake pendiente              | 60 s        |
| `/api/cron/sla-monitor`              | `0 8 * * 1-5`  | Alerta a ops si el SLA intake→firma se excede | 60 s        |
| `/api/cron/daily-report`             | `0 7 * * 1-5`  | Email diario de KPIs a ops                    | 60 s        |

Tests en `src/__tests__/api/cron-*.test.ts`. SLAs y runbook en
[docs/CRON_JOBS.md](docs/CRON_JOBS.md).

## Emails transaccionales (13 plantillas React Email)

Directorio [`src/emails/`](src/emails/), envío vía `sendEmail()`
([`src/lib/email/send.ts`](src/lib/email/send.ts), lazy).

`welcome` · `order-confirmation` · `intake-required` · `signature-required` ·
`document-ready` · `document-completed` · `subscription-active` ·
`payment-failed` · `sla-alert` · `daily-ops-report` · `review-ready` ·
`template-download-ready`.

Al añadir una plantilla: componente `.tsx` + test snapshot + test del handler
que la dispara (`vi.mock('@/lib/email/send')`).

## Integraciones n8n

- **Contact relay** (Afiladocs → n8n): `POST /api/contact` reenvía a
  `N8N_CONTACT_WEBHOOK_URL`.
- **Alerts ingest** (n8n → Afiladocs): `POST /api/webhooks/n8n-alerts` con
  `Authorization: Bearer ${N8N_ALERTS_WEBHOOK_SECRET}` → fila en
  `monitor_alerts` + email si `urgency = 'alta'` + `revalidateTag('alerts')`.
- Monitores n8n (BOE/DOGV, AEPD, CGPJ) alimentan el ingest. Payloads y curl de
  prueba en [docs/n8n-workflows.md](docs/n8n-workflows.md).

## Variables de entorno clave

Todas se declaran en `.env.example` y se consumen desde `src/lib/env.ts`;
`pnpm run check:env` falla si una env nueva no queda documentada.

| Variable                          | Scope         | Descripción                                              |
| --------------------------------- | ------------- | -------------------------------------------------------- |
| `STRIPE_SECRET_KEY`               | Server        | Clave secreta Stripe (nunca `NEXT_PUBLIC_`)              |
| `STRIPE_WEBHOOK_SECRET`           | Server        | `whsec_...` del endpoint de webhook                      |
| `NEXT_PUBLIC_SUPABASE_URL`        | Client+Server | URL del proyecto Supabase                                |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`   | Client+Server | Clave anónima Supabase                                   |
| `SUPABASE_SERVICE_ROLE_KEY`       | Server        | Operaciones privilegiadas (admin, signed URLs)           |
| `DATABASE_URL`                    | Server        | Pooler Prisma (6543, runtime; inyectado por Marketplace) |
| `DIRECT_URL`                      | Server        | Directo Prisma (5432, migraciones)                       |
| `RESEND_API_KEY`                  | Server        | Clave API Resend                                         |
| `DOCUSEAL_API_URL`                | Server        | URL base DocuSeal self-hosted                            |
| `DOCUSEAL_API_KEY`                | Server        | API key DocuSeal                                         |
| `DOCUSEAL_WEBHOOK_SECRET`         | Server        | HMAC para verificar webhooks DocuSeal                    |
| `EASYVERIFACTU_API_URL`           | Server        | Endpoint EasyVerifactu (sin guion bajo intermedio)       |
| `EASYVERIFACTU_API_KEY`           | Server        | API key EasyVerifactu (idem)                             |
| `UPSTASH_REDIS_REST_URL`          | Server        | Upstash (opcional; sin él no hay rate limit)             |
| `UPSTASH_REDIS_REST_TOKEN`        | Server        | Token Upstash                                            |
| `N8N_CONTACT_WEBHOOK_URL`         | Server        | Webhook n8n de contacto (opcional)                       |
| `N8N_ALERTS_WEBHOOK_SECRET`       | Server        | Bearer compartido con n8n para alertas                   |
| `CRON_SECRET`                     | Server        | Bearer de los cron jobs                                  |
| `NEXT_PUBLIC_SITE_URL`            | Build+Client  | Dominio propio (`https://afiladocs.com`)                 |
| `OBSERVABILITY_SENTRY_AUTH_TOKEN` | Build         | Subida de source maps                                    |

## Deploy Vercel

- [`vercel.json`](vercel.json): región `cdg1`; `maxDuration` por función
  (checkout y webhooks 30 s, n8n-alerts 15 s, contact 10 s, crons 60 s, health
  5 s).
- Deploy por integración Git: push a `main` despliega (`staging` y `develop`
  también habilitados). No cambiar `git.deploymentEnabled` sin coordinación y
  commit justificativo.
- Crons solo en producción (comportamiento por defecto de Vercel).
- `postinstall: prisma generate` ya configurado en `package.json`.
- Remoto único: `origin` →
  `https://github.com/Iniciativas-Alexendros/saas-afiladocs.git`.

## P0b — Go-live Stripe LIVE

Bloqueante para activar la tienda en producción (poblar los 10 productos en
Stripe LIVE y sus 10 templates DocuSeal, mapear `stripe_price_id` +
`docuseal_template_id` por SKU en `/ops/productos`, activar `is_active` solo con
ambos presentes, rotar `STRIPE_WEBHOOK_SECRET` y smoke test end-to-end).
Checklist viva, estado y secretos ya rotados:
[docs/runbooks/golive-stripe-live.md](docs/runbooks/golive-stripe-live.md).

## Convenciones

- Ramas `feat/` `fix/` `docs/` `chore/` (los agentes Cloud usan `cursor/…`)
- Hook husky: lint-staged (prettier + eslint) en pre-commit; Conventional
  Commits
- Idioma: README/CONTRIBUTING/docs de guía y runbooks en español
- No commitees `.next/`, `coverage/`, `.env.local` ni secretos
- Nunca `any` ni `@ts-ignore` sin justificación + issue

## Definition of Done

- Criterios de la traza cumplidos
- Check único `ci-gate` verde (agrega `quality`, `test`, `build`, `smoke`,
  `security`, `secrets` y `sca`)
- Docs canónicos actualizados si cambia el contrato (rutas, crons, componentes
  base o flujos de cliente/ops → doc correspondiente en el mismo PR)
- Sin secretos en el diff
