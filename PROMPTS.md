# Prompts utilizados

Registro de las instrucciones que definieron cada versión de StockSmart.

## v1.0.0 · Prompt inicial

```text
Actúa como desarrollador full-stack. Antes de escribir código, propón un plan breve (máximo 10 puntos) con la estructura de archivos y espera mi aprobación.

OBJETIVO
Construye "StockSmart", una app web para la encargada de compras de una ferretería pequeña. Le indica qué productos reponer, cuánto pedir y cuánto cuesta el pedido, y genera un resumen con IA. Todos los datos son ficticios y están en la carpeta data/.

STACK
- HTML, CSS y JavaScript sin frameworks ni paso de build. Interfaz en español, usable en celular.
- Función serverless de Vercel en api/resumen.js (Node 18+, fetch nativo).
- "npm start" levanta un servidor Node local sin dependencias que sirve los archivos y la ruta /api/resumen igual que Vercel.
- La lógica de cálculo va en módulos separados, usables desde el navegador y desde Node, con pruebas en "npm test" (node --test).

ENTRADA DE DATOS
1. Subir un CSV con columnas: sku, producto, categoria, stock_actual, venta_diaria, lead_time_dias, costo_unitario, lote_minimo.
2. Botón "Cargar datos de ejemplo" que use data/inventario_ejemplo.csv.
3. Formulario para agregar un producto a mano.
4. Parámetros editables: días de stock de seguridad (por defecto 3) y días de cobertura del pedido (por defecto 14).

CÁLCULO (botón "Calcular reposición"), por producto
- stock_seguridad = venta_diaria × dias_seguridad
- punto_reorden = venta_diaria × lead_time_dias + stock_seguridad
- cobertura_dias = stock_actual / venta_diaria (si venta_diaria = 0: mostrar "sin ventas" y estado OK)
- Estado: "Crítico" si cobertura_dias < lead_time_dias; "Reponer" si stock_actual ≤ punto_reorden; si no, "OK".
- Si es Crítico o Reponer: necesidad = venta_diaria × (lead_time_dias + dias_cobertura) + stock_seguridad − stock_actual; cantidad_sugerida = necesidad redondeada hacia arriba al múltiplo de lote_minimo (0 si necesidad ≤ 0).
- costo_pedido = cantidad_sugerida × costo_unitario
- fecha_estimada_quiebre = hoy + floor(cobertura_dias) días
- Orden: Crítico, luego Reponer, luego OK; dentro de cada grupo, menor cobertura primero; empate por sku.

RESULTADO
- Tarjetas: n.º de críticos, n.º a reponer, n.º OK y costo total del pedido.
- Tabla con color por estado y botón "Descargar orden de compra (CSV)".

IA
- Botón "Explicar con IA" que envía a /api/resumen solo los resultados calculados.
- /api/resumen llama a la API de Gemini con process.env.GEMINI_API_KEY y process.env.GEMINI_MODEL (si falta el modelo, usa un modelo Flash vigente según la documentación oficial). Pide en español: resumen ejecutivo de 3 a 5 frases, las 3 acciones más urgentes y un riesgo a vigilar, sin inventar datos que no estén en el JSON.
- Si falta la clave o la API falla: error claro, la interfaz muestra "IA no disponible" y un resumen automático sin IA. La app nunca se rompe por esto.
- Ninguna clave en el código: crea .env.example con GEMINI_API_KEY vacío y agrega .env a .gitignore.

VALIDACIÓN
- Archivo vacío o solo con cabecera: "El archivo no tiene filas de datos".
- Columnas faltantes: mensaje que las liste.
- Por fila: números vacíos, no numéricos o negativos; lead_time_dias y lote_minimo ≥ 1; producto vacío; sku duplicado. Excluye esas filas, procesa las válidas y muestra "Fila N: motivo" (la cabecera es la fila 1).
- Nunca mostrar NaN, Infinity ni undefined.

ENTREGABLES
README.md en español con propósito, cómo ejecutar en local, cómo configurar GEMINI_API_KEY en Vercel, formato del CSV y fórmulas.

Al terminar, ejecuta las pruebas, abre la app en el navegador con los datos de ejemplo y verifica el flujo completo. Resume qué hiciste y qué falta.
```

## v1.1.0 · Instrucción de mejora

**Observación al probar la v1.0.0** ([captura](docs/capturas/v1-pedido-sin-limite.png)): con `inventario_ejemplo.csv` el cálculo es correcto, pero el pedido sugerido suma **$ 1.809.600**, más del doble de lo que la ferretería puede gastar por semana ($ 800.000). La versión 1.0 no ayuda a decidir qué recortar.

```text
Revisé la primera versión con data/inventario_ejemplo.csv. El cálculo funciona, pero el pedido sugerido suma $1.809.600 y la ferretería solo puede gastar $800.000 por semana. La app no ayuda a decidir qué recortar.

MEJORA: agrega un campo opcional "Presupuesto disponible". Si está vacío, la app funciona como ahora.

REGLAS DE ASIGNACIÓN
1. Recorre los productos a pedir en el orden actual (Crítico primero, luego Reponer; menor cobertura primero; empate por sku).
2. Si el costo completo cabe en el saldo, apruébalo completo.
3. Si no cabe, aprueba la mayor cantidad de lotes completos que quepa ("Parcial"); si no cabe ni un lote, márcalo "Postergado".
4. Continúa con el siguiente producto aunque uno no haya cabido.

MOSTRAR
- Columnas "Cantidad aprobada" y "Asignación" (Completo / Parcial / Postergado).
- Tarjetas: total aprobado, saldo sin usar y monto postergado.
- Alerta visible si algún producto Crítico queda Parcial o Postergado.

ADEMÁS
- Valida el presupuesto: debe ser un número mayor que 0; si no, mensaje claro y no se calcula.
- La orden de compra CSV usa la cantidad aprobada.
- Envía la asignación a /api/resumen para que la IA explique qué se posterga y qué riesgo implica.
- Agrega pruebas automáticas con inventario_ejemplo.csv y presupuesto 800000, y actualiza el README.

Antes de cambiar código, muéstrame un plan corto de los cambios.
```

### Qué cambió

| Antes (v1.0.0) | Después (v1.1.0) |
| --- | --- |
| Sugería $ 1.809.600 sin considerar el dinero disponible. | Con $ 800.000 aprueba $ 757.200: los 4 críticos completos, FER-010 parcial (12 de 48 u) y FER-006 y FER-004 postergados. |
| Sin forma de saber qué recortar. | Panel de presupuesto con barra de uso, total aprobado, saldo y monto postergado. |
| — | Alerta si un crítico queda sin cubrir (con $ 600.000, FER-009 queda parcial). |
| La orden de compra incluía todo lo sugerido. | La orden de compra usa la cantidad aprobada e incluye la asignación. |
| La IA explicaba solo el pedido sugerido. | La IA explica qué se posterga y qué riesgo implica. |
| 37 pruebas automáticas. | 46 pruebas automáticas (9 nuevas para el presupuesto). |

## v1.2.0 · Orden de compra imprimible

**Observación tras la verificación de la v1.1.1:** al presentar el pedido al dueño hace falta imprimirlo o guardarlo en PDF en formato limpio, ya que la app solo permitía descargar un CSV.

```text
Al presentar el pedido al dueño necesito imprimirlo, y hoy solo puedo descargar un CSV. Agrega un botón "Imprimir orden de compra" junto a "Descargar orden de compra" que muestre una vista limpia con la fecha, los parámetros usados, el presupuesto (si hay), la tabla de productos aprobados con cantidad, costo unitario y costo total, y el total del pedido, lista para imprimir o guardar como PDF desde el navegador.

Requisitos:
- Debe usar la cantidad aprobada cuando hay presupuesto.
- Deshabilitado si no hay productos a pedir o si los resultados están desactualizados.
- Sin librerías externas y respetando la CSP de vercel.json (sin scripts ni estilos inline).
- Agrega pruebas automáticas para la lógica que arma la orden imprimible.
- Actualiza README.md y PROMPTS.md a la versión 1.2.0.
```

### Qué cambió

| Antes (v1.1.1) | Después (v1.2.0) |
| --- | --- |
| Solo se podía exportar la orden como CSV. | Botón **Imprimir orden de compra** junto a **Descargar orden de compra** con vista limpia lista para imprimir o guardar como PDF (`window.print()` y `@media print`). |
| Al imprimir la página se mostraba toda la interfaz. | `#print-order` muestra únicamente `"Orden de compra · StockSmart"`, fecha, días de seguridad y cobertura, presupuesto (si hay), tabla de productos aprobados y total, regenerándose antes de imprimir. |
| 47 pruebas automáticas. | 50 pruebas automáticas (3 nuevas para `buildPrintableOrder`). |
