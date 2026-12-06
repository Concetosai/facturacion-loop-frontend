# FacturacionLoop: herramientas pendientes (panel del empresario, antes de conectar)

Detalle de cada módulo: `MASTER_PLAN/PLAN_RULES`. Si los cuatro textos nuevos (Contador IA, KEEP IT, SAT/ADN, búsqueda y cierres) no están ahí, deben agregarse. Si algo contradice este plan, manda este plan y se pregunta.

## Reglas
- Una etapa a la vez. Detenerse al terminarla y esperar aprobación.
- Auditar primero: ya hay evaluaciones ADN, catálogo, motor de reglas y cierre de periodos. Completar, no rehacer.
- Respaldar el código y `data/portal-db.json` antes de editar.
- Solo datos de prueba. Sin CSD ni documentos reales mientras no haya autenticación; el túnel debe estar cerrado o protegido.
- Guardar mediante una capa de servicios, con `companyId` e identificadores únicos, para facilitar la conexión posterior.
- No conectar Laravel ni modificar facturación o timbrado.
- Reglas fiscales sin fuente oficial y validación de un contador: "pendiente de validación".
- Conservar el diseño. Listas compactas y detalles bajo demanda.

## Etapas y pruebas
| Etapa | Qué se hace | Prueba para aprobarla |
|---|---|---|
| 1. Base del panel | Corregir "noviembre" estando en diciembre, "Validado" con 0 documentos, textos sin despacho, menú cortado y botones sin función | Cada botón responde y las cifras coinciden con los registros |
| 2. Clientes y Receptores | Una sección, dos vistas, detección de RFC duplicado | Crear, editar, recargar y los datos siguen |
| 3. OCR en Mis Gastos | Autocaptura, edición, notas, original guardado, duplicados | Ticket legible, ticket borroso (campos vacíos, sin inventar) y ticket repetido (avisa) |
| 4. Listas y filtros | Lista/tabla, fechas, categorías, estados | Filtros combinados dan el total correcto |
| 5. Buscador global | Sugerencias agrupadas por módulo, incluye texto OCR | Encuentra por folio, RFC, importe y nombre, y abre el registro |
| 6. Cierre de periodo | Completar lo existente: resumen, archivo, reapertura con motivo | Cerrar no borra, repetir no duplica, reabrir queda registrado |
| 7. SAT y ADN Fiscal | Cuestionario adaptativo, resultado orientativo, lectura de Constancia | Nunca cambia el régimen; si hay discrepancia, la muestra |
| 8. KEEP IT | Conservar, referencia, descartar, pendiente de CFDI; ISR e IVA por separado | Una referencia no suma a gastos; sin régimen confirmado dice "provisional" |
| 9. Guía y preguntas frecuentes | Contenido por régimen, con fuente y vigencia; después capacitación | Lo no validado no se publica |

## Actualización de avance — 2026-12-05

### Etapa 1: implementada; pendiente de aceptación

Se aplicaron los cambios aprobados para la base del panel:
- El gráfico usa los movimientos registrados por fecha y muestra los meses del periodo seleccionado; no etiqueta datos de noviembre como si fueran de diciembre.
- El estado documental muestra "Sin documentos" si no hay documentos y los textos no atribuyen revisión o resguardo a un despacho no vinculado.
- En una pantalla de 320 px se revisó el menú y la navegación a SAT; se probaron las acciones rápidas, tarjetas indicadoras y apertura/cierre del modal para subir documentos.
- Se corrigió el flujo ADN local: evita la URL SAT con `/api` duplicado, carga desde el servidor local y conserva las respuestas; al recargar, continúa en la siguiente pregunta pendiente.

Archivos de la etapa y del flujo SAT relacionado:
- `src/components/DashboardView.tsx`
- `src/components/FinancialChart.tsx`
- `src/components/StatusText.tsx`
- `src/components/SATView.tsx`
- `src/components/AdnFiscalQuestionnaire.tsx`
- `src/services/sat/adnQuestions.ts`
- `src/lib/api.ts` y `src/lib/apiClient.ts` (enrutamiento local SAT y normalización de URL)

### Verificación y límites

- `npm run lint`, `npm run build` y la comprobación de whitespace acotada a los archivos de esta etapa pasaron. El build aún informa advertencias de configuración Vite y tamaño del bundle.
- Las pruebas de navegador usaron datos sintéticos. Diciembre mostró $0 porque no había movimientos sintéticos en ese mes; noviembre coincidió con sus registros.
- El arranque del panel sin simulación no quedó verificado: el servidor local no tiene `/api/companies`. Para probar la interfaz se simuló esa respuesta. Las operaciones que dependen de `http://localhost:8082/api` no se conectaron ni se modificaron; su guardado real sigue pendiente.
- No se verificaron todos los botones de todas las pantallas ni la persistencia contra Laravel. La prueba de ADN sí verificó el guardado local y la continuación tras recargar.
- `data/portal-db.json` no se modificó; su checksum coincidió con el respaldo previo. No se editaron `.env` ni Laravel. La comprobación global de whitespace señala un espacio en blanco final preexistente en `src/types/portal.ts`; se dejó intacto por estar fuera del alcance.

### Qué falta y qué sigue

1. Antes de dar por aceptada la etapa 1, iniciar el panel en el entorno habitual y confirmar diciembre, "Sin documentos", los textos sin despacho y el flujo ADN tras recargar. Si el arranque se bloquea por `/api/companies`, registrarlo como dependencia del backend local; no cambiar el backend externo como parte de esta etapa.
2. No iniciar la etapa 2 hasta recibir aprobación explícita. Antes de implementarla, resolver si Clientes y Receptores esperará a Laravel o tendrá persistencia local temporal; hoy sus llamadas dependen de la API externa.
3. Después de aprobar la etapa 2, ejecutar solo esa etapa, respaldar de nuevo y comprobar creación, edición y persistencia tras recargar con datos de prueba.

## Detalle de la etapa 3 (OCR en Mis Gastos)
1. Primero reproducir la falla actual del OCR con un ticket de prueba y mostrar el error exacto y su causa.
2. Reutilizar el servicio OCR existente y dejar el proveedor intercambiable. Si envía imágenes a un servicio externo, decir cuál antes de continuar.
3. Extraer: establecimiento, RFC, ubicación, folio, referencias, fecha, hora, conceptos, subtotal, descuentos, impuestos, total y forma de pago. Si hay XML, tiene prioridad.
4. Lo no leído queda vacío. Marcar la confianza por campo. De la tarjeta, como máximo los últimos 4 dígitos.
5. El usuario revisa, corrige, agrega notas y guarda. Nada se guarda como gasto sin su confirmación.
6. Conservar el original, el texto leído y las correcciones. La categoría es una sugerencia editable.
7. Lista de gastos con establecimiento, folio, fecha, categoría y total; el resto en la ficha.
8. Avisar de posibles duplicados sin bloquear.
9. Dejar el motor reutilizable para Compras y Recibos, que se harán después.

Las observaciones y revisión del contador quedan para la conexión.
En la etapa 8, el análisis de KEEP IT se inserta entre la lectura y el formulario.

## Se pospone hasta conectar
Facturación y CSD desde este panel, documentos y validación del contador, permisos compartidos, simulador fiscal, Mi Contador IA (un solo asistente con el de SAT) y Mis Ventas.

## Conexión (plan aparte, después)
Autenticación, aislamiento por empresa, vínculo contador-empresa, paso del JSON a la base compartida y pruebas de acceso cruzado.

## Prompt para la siguiente etapa
Lee `PLAN_PENDIENTES.md` y `MASTER_PLAN/PLAN_RULES`, además de la actualización de avance. Confirma qué queda pendiente de aceptar en la etapa 1 y propón únicamente el alcance de la etapa 2. No edites ni empieces la etapa 2 hasta recibir aprobación explícita. Resuelve primero si Clientes y Receptores esperará a Laravel o usará persistencia local temporal.

## Prompt para cada etapa
Aprobado. Ejecuta solo la etapa [número]. Respalda, di qué vas a reutilizar, implementa y haz las pruebas de esa etapa. Reporta archivos modificados, resultados y lo no verificado. Detente.
