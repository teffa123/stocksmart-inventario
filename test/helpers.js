import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Lee un archivo de la carpeta data/ del proyecto. */
export const readData = (name) => readFileSync(fileURLToPath(new URL(`../data/${name}`, import.meta.url)), 'utf8');

/** Fecha fija para que las pruebas no dependan del día en que se ejecutan. */
export const TODAY = new Date(2026, 10, 28); // 28 nov 2026
