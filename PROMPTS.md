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
