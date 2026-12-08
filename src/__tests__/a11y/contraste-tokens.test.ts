import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regresión de contraste WCAG 2.1 AA sobre los tokens semánticos de
 * `src/app/globals.css`.
 *
 * Fija el par reportado `--amber-600` (#db7706) sobre `--amber-50` (#fffbeb),
 * que daba 3,04:1, y los pares de `--primary` que fallaban en home, /tienda,
 * /login y /contacto (texto de acento y botones rellenos).
 *
 * Umbral AA: 4,5:1 para texto normal.
 */

const CSS = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

const ROOT_START = CSS.indexOf(":root");
const ROOT_BLOCK = CSS.slice(ROOT_START, CSS.indexOf("\n.dark", ROOT_START));

type Rgb = [number, number, number];

function token(name: string): Rgb {
  const match = ROOT_BLOCK.match(
    new RegExp(`--${name}\\s*:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`),
  );
  if (!match) throw new Error(`Token --${name} no encontrado en globals.css`);
  return hslToRgb(Number(match[1]), Number(match[2]), Number(match[3]));
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  const sector: Array<[number, number, number]> = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ];
  const [r, g, b] = sector[Math.floor(hue / 60) % 6];
  return [r + m, g + m, b + m].map((v) => Math.round(v * 255)) as Rgb;
}

function hexToRgb(hex: string): Rgb {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
}

function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (value: number): number => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function blend(foreground: Rgb, background: Rgb, alpha: number): Rgb {
  return foreground.map((value, i) =>
    Math.round(alpha * value + (1 - alpha) * background[i]),
  ) as Rgb;
}

const AA_TEXT = 4.5;

const amber50 = token("amber-50");
const amber600 = token("amber-600");
const primary = token("primary");
const primaryForeground = token("primary-foreground");
const mutedForeground = token("muted-foreground");
const background = token("background");
const white: Rgb = [255, 255, 255];

describe("contraste WCAG AA de los tokens semánticos", () => {
  it("el par reportado amber-600 sobre amber-50 supera 4,5:1", () => {
    // Antes: #db7706 sobre #fffbeb = 3,04:1.
    expect(contrast(hexToRgb("#db7706"), hexToRgb("#fffbeb"))).toBeLessThan(
      AA_TEXT,
    );

    expect(contrast(amber600, amber50)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("amber-600 admite texto blanco encima (botones/avisos)", () => {
    expect(contrast(white, amber600)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("primary como texto de acento sobre fondo y sobre blanco", () => {
    // Enlaces `text-primary` en /login (tarjeta blanca) y home.
    expect(contrast(primary, white)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(primary, background)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(primary, amber50)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("primary con tinte /10 mantiene legible su texto (chips de /tienda)", () => {
    const chip = blend(primary, background, 0.1);
    expect(contrast(primary, chip)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("primary-foreground sobre primary (botones rellenos)", () => {
    expect(contrast(primaryForeground, primary)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
  });

  it("muted-foreground sobre fondo y sobre el peor fondo observado del cookie banner", () => {
    expect(contrast(mutedForeground, background)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
    // #e9e8e7: fondo compuesto del aviso de cookies en la auditoría axe.
    expect(
      contrast(mutedForeground, hexToRgb("#e9e8e7")),
    ).toBeGreaterThanOrEqual(AA_TEXT);
  });
});
