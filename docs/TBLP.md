# Twelve Business Loyalty Program (TBLP) — MVP

Programa de lealtad como servicio: TBS lo configura, el establecimiento lo ofrece y sus clientes finales lo usan.
Los datos alimentan **Operational KPIs** (reporte ejecutivo) y generan el asiento contable del pasivo por puntos.

## Piezas

| Pieza | Archivo | Quién la usa |
|---|---|---|
| Base de datos y funciones | `supabase/migrations/20261218_tblp_loyalty_program.sql` | — |
| Pantalla de TBS ("Loyalty (TBLP)" en el menú, solo staff) | `src/TBSLoyalty.jsx` | Staff de TBS |
| Página pública (registro, tarjeta, caja) | `loyalty.html` + `src/loyaltyPublic.jsx` | Cajero y cliente final |
| Reglas de puntos, asientos, mensajes | `src/tbsLoyalty.js` | Ambas |
| Datos de demostración (gimnasio) | `docs/sql/tbs_loyalty_demo_seed.sql` | Presentaciones |
| Prueba de humo SQL | `docs/sql/tbs_loyalty_smoke_test.sql` | Antes de producción |

## Puesta en marcha (en una copia de Supabase primero)

1. SQL Editor: ejecutar `20261218_tblp_loyalty_program.sql`.
2. SQL Editor: ejecutar `docs/sql/tbs_loyalty_demo_seed.sql`. Cambia los códigos `2450`/`6850` si el cliente usa otros.
   En **Messages** salen la clave de caja demo y dos tokens de miembros (se muestran una sola vez).
3. Desplegar la app (`npm install` instala `qrcode`; `vite.config.js` ya publica `loyalty.html`).
4. Opcional: ejecutar `docs/sql/tbs_loyalty_smoke_test.sql` (debe terminar en `SMOKE_TEST_PASSED`).

## Enlaces

- Registro (QR fijo del mostrador): `/loyalty.html?p=<slug>` (demo: `?p=demogym01`)
- Caja: `/loyalty.html?d=<clave>` (se guarda en el navegador de la caja; un enlace por caja, desde la pantalla TBS)
- Recibo: `/loyalty.html?t=<codigo>` (el QR que imprime o muestra la caja)
- Tarjeta del cliente: `/loyalty.html?m=<token>` (el cliente la guarda en su teléfono; su QR es lo que escanea el cajero)

## Guion de demostración (10 minutos)

1. Caja: escribir un monto y generar el QR del recibo.
2. Teléfono del cliente: escanear el recibo, registrarse (nombre, teléfono, consentimiento) y ver los puntos.
3. Repetir con 2 recibos más hasta alcanzar un premio.
4. Caja: escanear (o pegar) la tarjeta del cliente y canjear. El saldo se actualiza en ambos lados.
5. Engine → Loyalty (TBLP) → Cierre mensual: calcular indicadores, **Publicar en Operational KPIs** y **Agregar a Journal Entries**.
6. Mostrar el reporte ejecutivo con los indicadores y el asiento (Dr gasto de lealtad / Cr pasivo por puntos).

## Cómo se conecta con la contabilidad

- Indicadores publicados (en `tbs_operational_metrics`, nombres con prefijo `TBLP -`): miembros activos, ventas identificadas, recompra, retención, tasa de canje, puntos en circulación, costo de canjes.
- Asiento mensual = cambio del pasivo (`puntos pendientes × valor por punto`) desde el último asiento registrado. Sube: Dr gasto / Cr pasivo. Baja: al revés.
  El asiento **no se escribe a la base de datos desde TBLP**: se entrega a Journal Entries con el flujo normal de la app.
- "Ventas identificadas" usa las ventas del Engine si las escribes en el cierre; si no, compara contra los recibos generados en caja.
- Los días y meses se cuentan en la zona horaria America/Puerto_Rico.

## Seguridad: qué está resuelto y qué falta

Resuelto: ninguna tabla es legible con la llave anónima; el público solo usa funciones; tokens y claves de caja se guardan con hash;
un recibo se reclama una sola vez; límite de puntos por 24 horas; canje solo desde una caja autorizada; toda la gestión es solo para staff (RLS).

Antes de usarlo con clientes reales:
- Verificación del teléfono por código (SMS/WhatsApp). Hoy el que tiene el enlace de su tarjeta tiene acceso a ella.
- Límite de intentos por IP (Supabase/Vercel) contra adivinación de códigos.
- Vencimiento de puntos (el tipo `expire` existe en el libro, falta el proceso mensual).
- Texto legal de consentimiento y política de privacidad aprobados por el cliente.
- Importar ventas del POS (CSV/API) como recibos para medir mejor "ventas identificadas".
- Vista de solo lectura para el dueño en el portal de clientes.
