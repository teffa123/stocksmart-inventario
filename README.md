# StockSmart

Simulador de reposición de inventario con IA para pequeños comercios. Carga un CSV con tu inventario, calcula qué productos se agotarán antes de que llegue el proveedor, cuánto pedir de cada uno y cuánto cuesta el pedido, y genera un resumen en lenguaje simple con Gemini.

## Ejecutar en local

Requisitos: Node.js 18.18 o superior. No hay dependencias que instalar.

```bash
npm start      # http://localhost:3000
npm test       # pruebas automáticas
```

Para activar la IA, copia `.env.example` como `.env` y completa `GEMINI_API_KEY`. Sin clave, la app funciona igual y muestra un resumen automático calculado sin IA.

## Formato del CSV

`sku, producto, categoria, stock_actual, venta_diaria, lead_time_dias, costo_unitario, lote_minimo`

Ejemplos en [`data/`](data/).
