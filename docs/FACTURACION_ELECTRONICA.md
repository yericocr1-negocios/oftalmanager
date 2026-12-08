# Facturación electrónica (Nubefact) — Diseño

Estado: **preparado, sin envío real**. La emisión se activa en una etapa posterior.

## Objetivo
Cada empresa (óptica/clínica) emite sus propias facturas y boletas electrónicas con **su propia cuenta de Nubefact** (su RUC, su ruta y su token). OFTALMANAGER nunca mezcla credenciales ni comprobantes entre empresas.

## Piezas ya creadas
| Pieza | Dónde | Para qué |
|---|---|---|
| `facturacion_config` | SQL 07 | Ruta, token (secreto), series F/B, modo pruebas/producción, por empresa |
| `guardar_facturacion_config()` | SQL 07 | Única forma de escribir la config. Solo admin. Token vacío = conservar |
| `comprobantes_electronicos` | SQL 07 | Cada comprobante: tipo, serie, número, cliente, totales, estado SUNAT, enlaces PDF/XML/CDR, payload y respuesta |
| `lib/nubefact.ts` | código | Valida reglas SUNAT básicas y arma el JSON para Nubefact (precios con IGV incluido) |
| Configuración → Facturación electrónica | UI | El dueño guarda ruta, token y series |

## Seguridad del token
- El token **no está en el código ni en el repo**: lo pega el dueño en la app y se guarda en la base.
- La app **no puede leerlo**: la tabla tiene permisos por columna (`GRANT SELECT` sin la columna `token`); solo se ve `token_configurado = true/false`.
- El envío a Nubefact se hará **desde el servidor** (route handler de Next.js), nunca desde el navegador, porque es el único lugar que puede usar el token.

## Flujo previsto (siguiente etapa)
1. En Ventas diarias / Venta especializada aparece el botón **"Emitir comprobante"** (boleta o factura según el documento del cliente: RUC → factura, DNI → boleta).
2. El navegador llama a `POST /api/facturacion/emitir` con el id de la venta (con la sesión del usuario).
3. El servidor:
   - verifica que el usuario pertenezca a la empresa de la venta;
   - lee `facturacion_config` con una función `SECURITY DEFINER` que devuelve ruta+token solo al servidor (o con la service role key guardada en variables de Vercel);
   - reserva el siguiente número de la serie (`MAX(numero)+1` dentro de una transacción con bloqueo, respaldado por `UNIQUE(empresa_id, serie, numero)`);
   - guarda el comprobante como `borrador` con el `payload` de `construirPayloadNubefact()`;
   - envía a la ruta de Nubefact con el token en la cabecera `Authorization` (verificar formato exacto en el manual de Nubefact);
   - guarda `respuesta`, `estado` (`aceptado` / `rechazado`), `sunat_descripcion` y los enlaces PDF/XML/CDR.
4. Si Nubefact no responde, el comprobante queda `enviado` y se reintenta (consulta de estado con `operacion: consultar_comprobante`).
5. Anulaciones: `operacion: generar_anulacion` → estado `anulado`. Notas de crédito/débito usan los tipos 3 y 4.

## Reglas a validar antes de emitir (ya en `validarComprobante`)
- Factura: cliente con RUC (11 dígitos) y serie que empieza con F.
- Boleta: serie con B; desde S/ 700 exige DNI.
- Cantidades > 0, precios ≥ 0, al menos un ítem.

## Pendiente de decidir al activar
- Si la emisión será automática al vender o con botón manual.
- Unidad de medida por producto (hoy todo `NIU`, unidades).
- Productos exonerados / inafectos (hoy todo gravado con IGV 18%).
- Detracciones (el producto tiene el campo `detraccion`).
