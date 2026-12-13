# PROJECT_CONTEXT — FacturacionLoop (Frontend / Portal)

## Resumen
- Portal web para gestión fiscal/contable (FacturacionLoop) orientado a empresa + despacho contable.
- Repo: `Concetosai/facturacion-loop-frontend` (rama activa reciente: `master`, commits `feat/fix` sobre clientes, gastos y evidencias).
- App SPA en React + TypeScript servida por Vite; incluye un backend local (BFF/API) en Express dentro de `api/` para modo local y funciones serverless en Vercel.

## Stack y runtime
- **UI:** React 19, TypeScript, Vite 8 (`@vitejs/plugin-react`), Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `motion`.
- **API local/BFF:** Express 4 + `tsx` (`api/index.ts`), ejecuta también Vite en middleware durante desarrollo.
- **Integraciones/libs:** `@google/genai`, `@react-oauth/google` (auth Google), `cloudinary` (evidencias), `dotenv`.
- **Build/deploy:** Vercel (`vercel.json`: build `npm run build` -> `dist`; rewrite `/api/(.*)` -> `/api/index.ts`; función con `maxDuration=60`, `memory=1024`).

## Comandos (package.json)
- `npm run dev` — levanta `tsx api/index.ts` (API local + frontend en dev).
- `npm run start` — igual a dev (`tsx api/index.ts`).
- `npm run build` — `vite build`.
- `npm run preview` — preview de Vite.
- `npm run lint` — `tsc --noEmit` (typecheck; no ESLint configurado).

## Estructura clave
- `src/App.tsx` — shell principal de la SPA: navegación, estado global de UI, carga de estado/empresas, ruteo por módulo, modales (carga documento, vínculo despacho), búsqueda global, filtros por módulo, preferencias de vista.
- `src/main.tsx` / `src/index.css` — bootstrap React.
- `src/components/` — vistas y modales por dominio:
  - `DashboardView`, `InvoicesView`, `OperationsViews` (compras/recibos/gastos), `ClientsView`, `DocumentsView`.
  - `MessagesAndRequestsViews`, `ProfileAndSettingsViews`, `ArchivedPeriodsView`, `SATView`.
  - `AccountantExtractedDocsView` (OCR/contador), `GlobalSearch`, `UniversalFilterBar`, `ViewModeSwitcher`.
  - Modales: `DocumentUploadModal`, `ExpenseCaptureModal`, `ClientCsvImportModal`, `FirmLinkModal`, `PeriodClosingModal`, `PortalAuthView`, etc.
- `src/lib/`
  - `apiClient.ts` — base HTTP (`API_BASE_URL`), auth token (`localStorage`), `X-Empresa-Id`, modo de datos (`local` | `laravel`), login Google/password/register/logout.
  - `api.ts` — `portalApi`: capa de dominio (state, companies, documentos, facturas, gastos/compras/recibos, clientes, evidencias Cloudinary, análisis de documentos, búsqueda, cierres, preferencias de vista).
  - `fiscalValidation.ts` / `cfdiXmlParser.ts` — validación fiscal SAT (RFC/régimen/CP/uso CFDI) y parseo CFDI XML.
- `src/types/portal.ts` — modelo de dominio central (empresa, clientes, facturas/compras/recibos/gastos, documentos, extracción/OCR, cierres de periodo, SAT/ADN, búsqueda global, filtros, preferencias).
- `src/services/` — lógica de negocio:
  - `documentIntelligence.ts`, `ocrService.ts`, `expenseOcrProvider.ts`.
  - `intelligence/` — pipeline de procesamiento: detección/clasificación, OCR/PDF/XML, normalización, validación, confianza, asistente, salida estructurada, cola.
  - `globalSearchService.ts`, `universalFilterService.ts`, `periodClosingService.ts`.
  - `sat/` — `adnQuestions.ts`, `fiscalRulesEngine.ts`, `regimesCatalog.ts`.
  - `evidenceStorageService.ts` — subida/URL firmada de evidencias (Cloudinary, server-side).
- `api/index.ts` — servidor Express (TS) que expone `/api/*`; persiste estado local en JSON (`api/data/portal-db.json`), maneja uploads (`api/data/uploads`), análisis documental, búsqueda/filtros/cierres, SAT y evidencias. Punto de entrada en dev.
- `api/data/` — datos locales (DB JSON + uploads). `data/` en raíz también existe (datos de apoyo).

## Módulos funcionales (UI)
`inicio`, `facturas`, `compras`, `recibos`, `gastos`, `clientes` (clientes/receptores fiscales), `documentos`, `archivo` (periodos archivados), `mensajes`, `solicitudes`, `contador_ocr` (documentos OCR para contador), `perfil`, `configuracion`, `sat` (tipo/flujo SAT/ADN presente en código).

## Modelo de datos / flujo (alto nivel)
- Estado del portal cargado vía `portalApi.getState()`; empresas vía `getCompanies()`; cambio de empresa con `X-Empresa-Id`.
- Documentos: carga/análisis (XML/PDF/imagen), extracción estructurada + confianza, ciclo de revisión contable, integración a módulos (compra/gasto/factura/recibo).
- Clientes: validación fiscal local (formato RFC, compatibilidad régimen/uso CFDI por persona física/moral, CP 5 dígitos) y estado de receptor fiscal.
- Evidencias: se suben al backend (firma Cloudinary server-side); URL de vista se solicita bajo demanda (no persistida en cliente).
- Búsqueda global con intención parseada (mes/año/monto/folio/módulo) sobre el estado del portal; filtros universales por módulo y modo de vista persistible.

## Configuración de entorno (.env.example)
- `VITE_GOOGLE_CLIENT_ID` — OAuth Google.
- `VITE_API_URL` — base del backend Laravel (producción: `https://facturacion.teclingoingles.com/api` por defecto en código).
- `VITE_DATA_MODE` — `local` (default fuera de prod) o `laravel` (forzado en prod). En local, `apiClient` fuerza base `window.location.origin/api`.
- `CLOUDINARY_*` (`CLOUD_NAME`, `API_KEY`, `API_SECRET`, `FOLDER_ROOT`, `URL_EXPIRES_SECONDS`) — solo server-side para evidencias.

## Convenciones / notas operativas
- Alias de importación: `@` -> raíz del proyecto (`vite.config.ts`).
- Typecheck: `npm run lint` (`tsc --noEmit`).
- No hay README en el repo; este archivo resume el contexto real del código.
- Hay archivos residuales en raíz (`{`, `0`, `crypto`, `express`, `fs`, `path`, `url`, `nohup.out`) y algunos `*.bak` en `src/components/`/`src/main.tsx.bak`: artefactos de trabajo, no parte del flujo de build.
- `api/data/portal-db.json` actúa como persistencia local del portal en modo local; tratar con cuidado (contiene estado de negocio).





COMANDOS DE REINICIO
Siempre ejecuta los comandos desde:
cd /home/rodhdz/Desktop/FacturacionLoop_MASTER/backend
Comandos seguros
# Levantar o actualizar sin borrar datos (el más importante)
docker compose up -d

# Ver estado
docker compose ps

# Reiniciar todo
docker compose restart

# Reiniciar solo la app
docker compose restart laravel.test

# Detener sin borrar datos ni volúmenes
docker compose stop

# Volver a levantar después de stop
docker compose start
Logs y diagnóstico
# Logs de la app en vivo
docker compose logs -f laravel.test

# Logs de la base de datos
docker compose logs -f pgsql

# Logs del túnel Cloudflare
docker logs -f fl-facturacion

# Logs del watchdog que recupera todo solo
tail -f ~/.local/state/fl-watchdog/watchdog.log
Verificar que está bien
curl -fsS https://facturacion.teclingoingles.com/up && echo OK
curl -fsS http://localhost:8082/up && echo OK
Si algo falla, forzar recuperación
/home/rodhdz/.local/bin/fl-watchdog.sh
Limpiar caché después de cambiar .env o configuración
docker compose exec laravel.test php artisan optimize:clear
docker compose restart laravel.test
Nunca ejecutes esto
docker compose down -v
docker volume rm facturacionloop-timbradoready_sail-pgsql
docker system prune --volumes
Esas tres borran la base de datos. docker compose down sin -v no borra datos, pero mejor usa stop para apagar y up -d para levantar.