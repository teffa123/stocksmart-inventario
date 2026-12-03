# Pruebas de StockSmart

Pruebas ejecutadas sobre la versión **1.1.1** el 3 de diciembre de 2026 (la prueba 1 y la 2 también se corrieron sobre la 1.0.0 antes de la mejora), en Chrome (escritorio 1440 × 900 y móvil 390 × 844), con el servidor local (`npm start`) y los archivos de [`data/`](../data/). Parámetros: 3 días de seguridad y 14 días de cobertura.

## Resumen

| # | Caso | Datos usados | Resultado esperado | Qué ocurrió | Estado |
| --- | --- | --- | --- | --- | --- |
| 1 | Uso habitual | `inventario_ejemplo.csv` (12 productos), sin presupuesto | 4 Críticos, 3 Reponer, 5 OK; pedido de $ 1.809.600; FER-012 “sin ventas”; resumen en español | 4 / 3 / 5 y $ 1.809.600 (7 productos, 420 u). Orden: FER-003, FER-001, FER-011, FER-009. FER-012 muestra “sin ventas”. El resumen nombra los 3 críticos más urgentes. La orden de compra descargada tiene 7 filas. | Cumple |
| 2 | Datos vacíos o inválidos | (a) `inventario_vacio.csv`; (b) `inventario_invalido.csv` (8 filas) | (a) “El archivo no tiene filas de datos”, sin tabla. (b) 6 errores con fila y motivo; se procesan INV-006 (Crítico, 42 u, $ 310.800) e INV-007 (OK); sin NaN | (a) Aviso “No se pudo usar el archivo · El archivo no tiene filas de datos.”; botón Calcular deshabilitado. (b) Aviso con las 6 filas exactas (2, 3, 4, 5, 6 y 9); INV-006 Crítico, 42 u, $ 310.800; INV-007 OK. Ningún NaN, undefined ni Infinity en pantalla. | Cumple |
| 3 | Comprueba la mejora | `inventario_ejemplo.csv` + presupuesto $ 800.000 | 4 críticos completos; FER-010 parcial (12 de 48 u); FER-006 y FER-004 postergados; aprobado $ 757.200; saldo $ 42.800; postergado $ 1.052.400; sin alerta | “4 completos · 1 parcial · 2 postergados”; uso 94,7 %; aprobado $ 757.200 (256 u), saldo $ 42.800, postergado $ 1.052.400; mensaje “Todos los productos críticos quedan cubiertos por completo”. La orden de compra tiene 5 filas con la cantidad aprobada. | Cumple |

## Detalle

### Prueba 1 · Uso habitual

- **Pasos:** Usar datos de ejemplo → Calcular reposición → Explicar con IA → Descargar orden de compra.
- **Esperado:** 4 Críticos (FER-003, FER-001, FER-011, FER-009), 3 Reponer (FER-010, FER-006, FER-004), 5 OK; costo total $ 1.809.600.
- **Obtenido:** coincide en todos los valores. Archivo `orden_compra_2026-12-03.csv` con cabecera `sku;producto;categoria;estado;cantidad;costo_unitario;costo_total` y 7 filas.
- **IA:** en local, sin `GEMINI_API_KEY`, la app mostró “Resumen automático (sin IA)” e indicó el motivo, sin errores. La integración con Gemini está cubierta por pruebas automáticas con la API simulada (ver más abajo).
- **Captura:** [prueba-1-uso-habitual.png](capturas/prueba-1-uso-habitual.png)

### Prueba 2 · Datos vacíos o inválidos

- **(a) Archivo vacío:** aviso “El archivo no tiene filas de datos.”, sin tabla y con el cálculo deshabilitado. [Captura](capturas/prueba-2a-archivo-vacio.png)
- **(b) Archivo con errores:** la app excluyó 6 filas y procesó las 2 válidas:

  | Fila | Motivo informado |
  | --- | --- |
  | 2 | stock_actual está vacío |
  | 3 | venta_diaria no puede ser negativo (-3) |
  | 4 | lead_time_dias no es un número válido ("diez") |
  | 5 | producto está vacío |
  | 6 | lote_minimo debe ser mayor o igual a 1 (0) |
  | 9 | sku INV-007 duplicado (ya aparece en la fila 8) |

  [Captura](capturas/prueba-2b-datos-invalidos.png)

### Prueba 3 · Mejora de presupuesto

| SKU | Estado | Sugerido | Aprobado | Asignación | Costo aprobado |
| --- | --- | --- | --- | --- | --- |
| FER-003 | Crítico | 72 u | 72 u | Completo | $ 129.600 |
| FER-001 | Crítico | 80 u | 80 u | Completo | $ 360.000 |
| FER-011 | Crítico | 72 u | 72 u | Completo | $ 64.800 |
| FER-009 | Crítico | 20 u | 20 u | Completo | $ 156.000 |
| FER-010 | Reponer | 48 u | 12 u | Parcial | $ 46.800 |
| FER-006 | Reponer | 32 u | 0 u | Postergado | — |
| FER-004 | Reponer | 96 u | 0 u | Postergado | — |
| **Total** | | **420 u** | **256 u** | | **$ 757.200** |

[Captura](capturas/prueba-3-presupuesto.png) · [Antes de la mejora (v1.0.0)](capturas/v1-pedido-sin-limite.png)

### Comprobaciones adicionales

| Caso | Resultado |
| --- | --- |
| Presupuesto $ 600.000 (recalcula en vivo al escribir) | Alerta “1 producto crítico no queda cubierto”: FER-009, 5 de 20 u. Aprobado $ 593.400. [Captura](capturas/presupuesto-insuficiente.png) |
| Presupuesto “-5” | Mensaje “Presupuesto: ingresa un monto mayor que 0…”; campo marcado como inválido; no se calcula. |
| Presupuesto vacío | Vuelve al comportamiento de la v1.0.0 (pedido completo, sin panel de presupuesto). |
| Presupuesto escrito como “800.000” o “$ 800.000” | Se interpreta como 800000. |
| Producto agregado a mano con SKU repetido | “Revisa: el SKU INV-006 ya existe.” |
| Celular (390 px) | Sin desplazamiento horizontal de la página; la tabla se desplaza dentro de su tarjeta. [Captura](capturas/movil.png) |
| Modo oscuro del sistema | Se aplica automáticamente. [Captura](capturas/modo-oscuro.png) |
| Ruta de IA sin clave | Respuesta 503 `NO_API_KEY`; la interfaz muestra el resumen automático. |
| Presupuesto “abc” después de calcular | Los resultados se atenúan y se bloquean la descarga y la IA hasta corregir el valor. |
| Costo “4.500” en el CSV | Se rechaza por ambiguo, con la sugerencia de escribir 4500 o usar coma decimal. |

## Pruebas automáticas

`npm test` → **47 pruebas, 47 correctas**.

| Archivo | Qué cubre |
| --- | --- |
| `test/csv.test.js` | Separador `,`/`;`, comillas, BOM, CRLF, numeración de filas, escape y neutralización de fórmulas al exportar |
| `test/inventory.test.js` | Archivos de ejemplo, vacío, inválido, columnas faltantes, cabeceras con tildes, coma decimal, números ambiguos como “4.500” |
| `test/replenishment.test.js` | Estados, orden de prioridad, cantidades por lote, casos límite, fechas, coma flotante, parámetros |
| `test/budget.test.js` | Asignación con $ 800.000 y $ 600.000, nunca exceder el presupuesto, formatos de monto, datos para la IA |
| `test/summary.test.js` | Datos enviados a la IA y resumen automático |
| `test/ai-service.test.js` | Ruta `/api/resumen` con Gemini simulado: éxito, sin clave, modelo configurable, errores 429/403/500, red caída, límite de solicitudes, validación del JSON y del prompt |

## Verificación en producción

Después de desplegar en Vercel con `GEMINI_API_KEY`, repetir la prueba 3 y pulsar **Explicar con IA**: la etiqueta debe decir “Generado con IA · gemini-3.8-flash” y el texto debe mencionar lo postergado. Esta verificación queda pendiente para el entorno publicado: en las pruebas locales no había una clave configurada, por lo que se validó la integración con la API simulada.
