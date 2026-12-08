# Verificación funcional y automática de StockSmart (Antigravity)

- **Fecha:** 2026-12-07
- **Entorno:** Windows · Node.js `v26.14.0` · npm `11.21.3` · Servidor local `http://localhost:3000` (`npm start`)
- **Parámetros base:** 3 días de seguridad, 14 días de cobertura (sin `GEMINI_API_KEY` configurada; respaldo automático sin IA).

## Resultado de `npm test`

- **Comando:** `npm test` (`node --test`)
- **Resultado:** **47 pruebas ejecutadas · 47 correctas · 0 fallos** (`tests 47`, `pass 47`, `fail 0`, duración `150.18 ms`).
- **Cobertura verificada:** lector y exportador CSV (`test/csv.test.js`), esquema y validación de inventario (`test/inventory.test.js`), cálculo de reposición (`test/replenishment.test.js`), asignación de presupuesto (`test/budget.test.js`), resumen automático y payload de IA (`test/summary.test.js`), y servicio `/api/resumen` con Gemini simulado (`test/ai-service.test.js`).

## Pruebas funcionales en navegador

| Prueba | Datos usados | Resultado esperado | Resultado obtenido | Cumple (sí/no) |
| --- | --- | --- | --- | --- |
| **1. Uso habitual** | `inventario_ejemplo.csv` (12 productos), sin presupuesto (`3` días seguridad, `14` cobertura) | 4 Críticos (`FER-003`, `FER-001`, `FER-011`, `FER-009`), 3 Reponer (`FER-010`, `FER-006`, `FER-004`), 5 OK; costo total `$ 1.809.600` (7 productos, 420 u); `FER-012` con `"sin ventas"`; resumen en español | 4 Críticos (`FER-003`, `FER-001`, `FER-011`, `FER-009`), 3 Reponer, 5 OK; costo `$ 1.809.600` (`7 productos · 420 unidades`); `FER-012` muestra `sin ventas`; al pulsar **Explicar con IA** sin clave, muestra `Resumen automático (sin IA)` con los 3 críticos urgentes y riesgo principal. ([Captura](capturas/antigravity/prueba-1.png)) | **Sí** |
| **2a. Archivo vacío** | `data/inventario_vacio.csv` (solo cabecera) | Aviso `"El archivo no tiene filas de datos."`, sin tabla y botón **Calcular reposición** deshabilitado | Aviso `No se pudo usar el archivo · El archivo no tiene filas de datos.`, resultados/tabla ocultos y `#btn-calc` deshabilitado (`disabled = true`). ([Captura](capturas/antigravity/prueba-2a.png)) | **Sí** |
| **2b. Archivo con errores** | `data/inventario_invalido.csv` (8 filas de datos) | 6 errores con fila exacta (`2, 3, 4, 5, 6 y 9`) y motivo; se procesan `INV-006` (Crítico, 42 u, `$ 310.800`) e `INV-007` (OK); sin `NaN`, `undefined` ni `Infinity` | Aviso `Se excluyeron 6 filas con errores` listando exactamente las filas `2`, `3`, `4`, `5`, `6` y `9` con sus motivos; tras calcular, muestra `INV-006` (Crítico, `42 u`, `$ 310.800`) e `INV-007` (OK) sin `NaN`, `undefined` ni `Infinity`. ([Captura](capturas/antigravity/prueba-2b.png)) | **Sí** |
| **3a. Presupuesto $ 800.000** | `inventario_ejemplo.csv` + presupuesto `800000` | 4 críticos completos; `FER-010` parcial (12 de 48 u); `FER-006` y `FER-004` postergados; aprobado `$ 757.200` (256 u); saldo `$ 42.800`; postergado `$ 1.052.400`; sin alerta de crítico descubierto | `4 completos · 1 parcial · 2 postergados`; uso `94,7 %`; aprobado `$ 757.200` (`256 unidades`); saldo `$ 42.800`; postergado `$ 1.052.400`; `FER-010` con `12 u` (`Parcial`), `FER-006` y `FER-004` (`Postergado`); mensaje `Todos los productos críticos quedan cubiertos por completo.` ([Captura](capturas/antigravity/prueba-3-800000.png)) | **Sí** |
| **3a (descarga CSV). Orden de compra** | `inventario_ejemplo.csv` + presupuesto `800000` → **Descargar orden de compra** | CSV descargado con 5 productos y columna de asignación | Archivo `orden_compra_2026-12-07.csv` (6 líneas: cabecera `sku;producto;categoria;estado;cantidad_sugerida;asignacion;cantidad;costo_unitario;costo_total` + 5 filas: `FER-003`, `FER-001`, `FER-011`, `FER-009` en `Completo` y `FER-010` en `Parcial` con `12` u). | **Sí** |
| **3b. Presupuesto $ 600.000** | `inventario_ejemplo.csv` + presupuesto `600000` | Alerta de crítico no cubierto (`FER-009`, 5 de 20 u); aprobado `$ 593.400` | Alerta `1 producto crítico no queda cubierto con este presupuesto` · `FER-009 · Llave de paso 1/2 pulgada: se aprueban 5 de 20 u.`; aprobado `$ 593.400` (`229 unidades`), saldo `$ 6.600`, postergado `$ 1.216.200`. ([Captura](capturas/antigravity/prueba-3-600000.png)) | **Sí** |
| **3c. Presupuesto negativo (`-5`)** | `inventario_ejemplo.csv` + presupuesto `-5` | Mensaje de validación y no se calcula | `#p-presupuesto` marcado inválido (`aria-invalid="true"`) con mensaje `Presupuesto: ingresa un monto mayor que 0, por ejemplo 800.000, o déjalo vacío para no limitar el pedido.`; no recalcula, atenúa resultados previos (`is-stale`) y deshabilita IA y descarga. ([Captura](capturas/antigravity/prueba-3-negativo.png)) | **Sí** |
| **Vista móvil (390 px)** | `inventario_ejemplo.csv` + presupuesto `800000`, viewport `390 × 844` | Sin desplazamiento horizontal de la página | `html`, `body` y `main` miden `375,43 px` (`≤ 390 px`) sin desbordamiento horizontal de página; la tabla (`934,23 px`) queda contenida en `.table-wrap` (`310,29 px`). ([Captura](capturas/antigravity/prueba-movil-390.png)) | **Sí** |

## Capturas guardadas

Todas las capturas se guardaron en [`docs/capturas/antigravity/`](capturas/antigravity/):

- [`prueba-1.png`](capturas/antigravity/prueba-1.png)
- [`prueba-2a.png`](capturas/antigravity/prueba-2a.png)
- [`prueba-2b.png`](capturas/antigravity/prueba-2b.png)
- [`prueba-3-800000.png`](capturas/antigravity/prueba-3-800000.png)
- [`prueba-3-600000.png`](capturas/antigravity/prueba-3-600000.png)
- [`prueba-3-negativo.png`](capturas/antigravity/prueba-3-negativo.png)
- [`prueba-movil-390.png`](capturas/antigravity/prueba-movil-390.png)
