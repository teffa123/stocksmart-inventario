# StockSmart

**Simulador de reposición de inventario con IA para pequeños comercios.**
Carga tu inventario, detecta qué productos se agotarán antes de que llegue el proveedor, calcula cuánto pedir de cada uno, ajusta el pedido a tu presupuesto y obtén un resumen en lenguaje simple generado con Gemini.

- **Aplicación publicada:** [stocksmart-inventario.vercel.app](https://stocksmart-inventario.vercel.app)
- **Versión actual:** 1.2.0 · [historial](#historial-de-versiones) · [pruebas documentadas](docs/PRUEBAS.md) · [prompts](PROMPTS.md)

![StockSmart con el pedido ajustado a un presupuesto de $ 800.000](docs/capturas/funcion-principal.png)

---

## Problema que resuelve

| | |
| --- | --- |
| **Usuaria** | Encargada de compras de una ferretería de barrio con unos 300 productos (datos ficticios). |
| **Problema** | Cada semana decide qué reponer mirando una planilla “a ojo”: se queda sin productos de alta rotación y, a la vez, inmoviliza dinero en otros. |
| **Resultado** | En segundos obtiene una orden de compra priorizada, ajustada a su presupuesto y descargable, más un resumen con IA para justificar el pedido ante el dueño. |

## Funcionalidades

- **Entrada de datos:** carga de CSV (arrastrar o elegir), datos de ejemplo con un clic y formulario para agregar productos a mano.
- **Validación robusta:** archivo vacío, columnas faltantes y errores por fila (`Fila N: motivo`); las filas válidas se procesan igual. Acepta separador `,` o `;`, coma decimal, cabeceras con tildes y celdas entre comillas; rechaza valores ambiguos como `4.500`.
- **Cálculo de reposición:** punto de reorden, cobertura en días, fecha estimada de quiebre, estado (Crítico / Reponer / OK) y cantidad sugerida redondeada al lote mínimo.
- **Presupuesto (v1.1):** asigna primero a los críticos y marca cada producto como Completo, Parcial o Postergado; alerta si un crítico queda sin cubrir.
- **Resumen con IA:** Gemini redacta un resumen ejecutivo, las tres acciones más urgentes y el principal riesgo. Si la IA no está disponible, la app muestra un resumen automático calculado sin IA.
- **Orden de compra:** descarga en CSV lista para abrir en Excel (separador `;`, UTF-8 con BOM) y vista limpia para imprimir o guardar como PDF desde el navegador (usando las cantidades aprobadas si hay presupuesto).
- **Simulación en vivo:** después del primer cálculo, cambiar un parámetro recalcula el plan al instante.
- **Interfaz:** responsive (celular y escritorio), modo oscuro automático, accesible con teclado y lector de pantalla.

## Cómo calcula

Para cada producto:

| Concepto | Fórmula |
| --- | --- |
| Stock de seguridad | `venta_diaria × días_seguridad` |
| Punto de reorden | `venta_diaria × lead_time_dias + stock_seguridad` |
| Cobertura | `stock_actual / venta_diaria` (si no hay ventas: “sin ventas”, estado OK) |
| Estado | **Crítico** si cobertura < lead time · **Reponer** si stock ≤ punto de reorden · **OK** en otro caso |
| Necesidad | `venta_diaria × (lead_time_dias + días_cobertura) + stock_seguridad − stock_actual` |
| Cantidad sugerida | necesidad redondeada hacia arriba al múltiplo de `lote_minimo` |
| Fecha de quiebre | hoy + días de cobertura (truncados) |

Orden de prioridad: Crítico → Reponer → OK; dentro de cada grupo, menor cobertura primero; empate por SKU.

**Asignación de presupuesto:** se recorren los productos a pedir en ese orden. Si el costo completo cabe en el saldo, se aprueba completo; si no, se aprueban los lotes completos que quepan (Parcial); si no cabe ninguno, queda Postergado. Se continúa con el siguiente producto aunque uno no haya cabido.

## Ejecutar en local

Requisitos: **Node.js 20 o superior**. No hay dependencias que instalar.

```bash
git clone <URL de este repositorio>
cd stocksmart-inventario
npm start        # abre http://localhost:3000
npm test         # 50 pruebas automáticas
```

Luego pulsa **Usar datos de ejemplo → Calcular reposición**.

## Configurar la IA (Gemini)

1. Crea una clave gratuita en [Google AI Studio](https://aistudio.google.com/apikey).
2. **En local:** copia `.env.example` como `.env` y completa `GEMINI_API_KEY`. El servidor local lo lee al iniciar.
3. **En Vercel:** Settings → Environment Variables → agrega `GEMINI_API_KEY` (y opcionalmente `GEMINI_MODEL`). Vuelve a desplegar.

| Variable | Obligatoria | Valor por defecto |
| --- | --- | --- |
| `GEMINI_API_KEY` | Sí, para usar IA | — |
| `GEMINI_MODEL` | No | `gemini-3.8-flash` |

La clave solo vive en el servidor: el navegador llama a `/api/resumen` y nunca la ve. Sin clave, la app funciona completa y muestra el resumen automático.

## Publicar en Vercel

1. Sube el repositorio a GitHub (público, para que el docente pueda revisarlo).
2. En [vercel.com/new](https://vercel.com/new), importa el repositorio. Framework Preset: **Other**; sin comando de build.
3. Agrega `GEMINI_API_KEY` en Environment Variables y despliega.
4. Comparte el **dominio de producción corto** (`<proyecto>.vercel.app`, en Settings → Domains). Verifícalo en una ventana de incógnito.

`vercel.json` configura cabeceras de seguridad (CSP, `nosniff`, `Referrer-Policy`) y el tiempo máximo de la función.

## Pruebas

- **Automáticas:** `npm test` ejecuta 50 pruebas con `node:test` sobre el lector CSV, la validación, el cálculo, el presupuesto, la orden imprimible, el resumen y la ruta de IA (con la API de Gemini simulada).
- **Funcionales:** las tres pruebas de la actividad (uso habitual, datos vacíos o inválidos y la mejora de presupuesto), con datos, resultado esperado, resultado obtenido y capturas, están en [`docs/PRUEBAS.md`](docs/PRUEBAS.md).

Datos de ejemplo (todos ficticios) en [`data/`](data/):

| Archivo | Uso |
| --- | --- |
| `inventario_ejemplo.csv` | 12 productos válidos: 4 críticos, 3 a reponer, 5 OK |
| `inventario_invalido.csv` | 8 filas: 6 con errores distintos y 2 válidas |
| `inventario_vacio.csv` | Solo cabecera; sirve también como plantilla |

## Estructura del proyecto

```text
stocksmart-inventario/
├── index.html               Interfaz
├── assets/
│   ├── css/app.css          Estilos (tokens, modo oscuro, responsive)
│   └── js/                  app.js (controlador) · view.js (render) · dom.js · ai-client.js
├── src/
│   ├── core/                Lógica pura, compartida por navegador y Node
│   │   ├── csv.js           Lectura/escritura CSV
│   │   ├── inventory.js     Esquema y validación
│   │   ├── replenishment.js Cálculo de reposición y presupuesto
│   │   ├── summary.js       Datos para la IA y resumen automático
│   │   └── format.js        Formato de montos, números y fechas
│   └── server/ai-service.js Prompt, llamada a Gemini y validación (solo servidor)
├── api/resumen.js           Función serverless de Vercel
├── scripts/dev-server.js    Servidor local sin dependencias
├── data/                    CSV de ejemplo
├── test/                    Pruebas automáticas
└── docs/                    Pruebas documentadas y capturas
```

## Seguridad y privacidad

- Ninguna clave en el código: `.env` está en `.gitignore`; la clave se lee de variables de entorno del servidor.
- Solo se envían a la IA los **resultados calculados** (hasta 25 productos), nunca el archivo original.
- El servidor valida y acota el JSON recibido, limita a 10 solicitudes por minuto por cliente y aplica un tiempo máximo a la llamada.
- El prompt indica a la IA que trate los textos del CSV como datos y no como instrucciones.
- La interfaz inserta todo el texto como nodos de texto (sin `innerHTML`) y la CSP bloquea scripts externos.
- La orden de compra exportada neutraliza fórmulas para evitar inyección CSV en Excel.

## Historial de versiones

| Versión | Cambios |
| --- | --- |
| **1.2.0** | Botón **Imprimir orden de compra** junto a la descarga CSV con vista limpia para imprimir o guardar como PDF (fecha, parámetros, presupuesto si existe, productos aprobados y total), respetando la CSP y con pruebas automáticas de `buildPrintableOrder`. |
| **1.1.1** | Correcciones tras revisión: “4.500” en el CSV se rechaza por ambiguo; resultados marcados como desactualizados si un parámetro es inválido; servidor local robusto ante URL malformadas y cuerpos grandes; Node 20+. |
| **1.1.0** | Presupuesto disponible con asignación priorizada (Completo / Parcial / Postergado), panel de presupuesto, alerta de críticos sin cubrir, orden de compra y resumen de IA con la cantidad aprobada. |
| **1.0.0** | Carga y validación de datos, cálculo de reposición, indicadores, tabla filtrable, orden de compra, resumen con Gemini y respaldo sin IA. |

Cada versión tiene su etiqueta Git (`v1.0.0`, `v1.1.0`, `v1.1.1`). Los prompts que definieron cada una están en [`PROMPTS.md`](PROMPTS.md).

## Licencia

[MIT](LICENSE). Datos ficticios con fines académicos.
