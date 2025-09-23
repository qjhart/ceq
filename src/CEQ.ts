import { Int, checkIsInt } from "./Int";
import { POT, power } from "./POT";

/**
 * Custom error thrown when CEQ parsing fails.
 */
export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

export type Ceq = string;
export type Point = [number, number];
export type Bounds = [[number, number], [number, number]];

/**
 * Parsed representation of a CEQ code.
 */
export interface ParsedCEQ {
  ceq: string;
  prefix: string;
  scheme: string;
  hex: string;
  b4: string;
  quad: [number, number];
}

export interface Options {
  /** Minimum CEQ size (power of two). */
  min?: POT;
  /** Size of CEQ region (power of two). */
  size?: POT;
  // units?: "km" | "m";
}

/**
 * Default CEQ options.
 */
export const DefaultOptions = {
  min: 0.125,
  size: 1,
} satisfies Options;

/** CEQ matching regex. */
const CEQ_REGEX =
  /^(.*[:/])?(([7EF])|([012389AB])([0-9A-F]*)(\.([0-3]*))?)$/i;

/**
 * Internal helper to validate and extract regex groups from a CEQ string.
 */
function parseRe(ceq: Ceq): RegExpMatchArray {
  const m = ceq.match(CEQ_REGEX);
  if (!m) {
    throw new ParseError(`${ceq} is not a valid CEQ code`);
  }
  return m;
}

/**
 * Converts base-4 digits into hex with remainder.
 *
 * @param b4 Base-4 string
 * @returns Tuple [hexString, leftoverB4]
 */
function b4ToHex(b4: string): [string, string] {
  let hex = "";
  while (b4 && b4.length > 1) {
    const h = parseInt(b4.charAt(0), 8);
    const l = parseInt(b4.charAt(1), 8);
    const x = ((h << 2) | l).toString(16).toLowerCase();
    hex += x;
    b4 = b4.slice(2);
  }
  return [hex, b4];
}

/**
 * Parse a CEQ string into its structured components.
 *
 * @param ceq Input CEQ string
 * @returns ParsedCEQ object
 * @throws {ParseError} if string is invalid
 *
 * @example
 * ```ts
 * parse("7"); // { prefix: "7", scheme: "", hex: "", ... }
 * ```
 */
export function parse(ceq: Ceq): ParsedCEQ {
  const m = parseRe(ceq);

  const prefix = (m[4] ?? m[2]).toLowerCase();
  const hex = (m[5] ?? "").toLowerCase();
  let b4 = m[7] ?? "";
  let quad: [number, number] = [0, 0];

  if (m[4]) {
    const p = parseInt(m[4]);
    quad = [(p & 0x02) ? -1 : 1, (p & 0x01) ? -1 : 1];
  }

  let hexFinal = hex;
  if (b4 && b4.length > 1) {
    [hexFinal, b4] = b4ToHex(b4);
  }

  const scheme = m[1] ?? "";
  const ceqFinal = scheme + prefix + hexFinal + (b4 ? "." + b4 : "");

  return {
    ceq: ceqFinal,
    prefix,
    scheme,
    hex: hexFinal,
    b4,
    quad,
  };
}

/**
 * Validate if a CEQ string is well-formed.
 *
 * @param ceq Input CEQ string
 * @returns true if valid
 */
export function isValid(ceq: string): boolean {
  try {
    parse(ceq);
    return true;
  } catch (e) {
    return e instanceof ParseError ? false : true;
  }
}

/**
 * Normalize a CEQ string to its canonical form.
 *
 * @param ceq Input CEQ string
 * @returns Canonical CEQ string
 */
export function canonical(ceq: string): string {
  return parse(ceq).ceq;
}

/**
 * Compute CEQ axis strings from a CEQ code.
 *
 * @param ceq CEQ string
 * @returns [xAxis, yAxis]
 */
export function axis(ceq: string): [string, string] {
  const t = parse(ceq);

  switch (t.prefix) {
    case "7":
      return ["4", "5"];
    case "e":
      return ["e", "e"];
    case "f":
      return ["f", "f"];
  }

  const p = (parseInt(t.prefix, 16) + 8).toString(16);
  let x = p;
  let y = p;

  for (const ch of t.hex) {
    const v = parseInt(ch, 16);
    x += (v & 0b0101).toString(16);
    y += (v & 0b1010).toString(16);
  }

  if (t.b4) {
    const v = parseInt(t.b4, 4);
    x += "." + (v & 0b01).toString(4);
    y += "." + (v & 0b10).toString(4);
  }

  return [x.toLowerCase(), y.toLowerCase()];
}

/**
 * Compute bounding box for a CEQ region.
 *
 * @param ceq CEQ string
 * @returns Bounds as [[xMin,xMax],[yMin,yMax]]
 */
export function bounds(ceq: string): Bounds {
  const nMax = 10;
  let quad: [number, number] = [1, 1];
  let x = 0;
  let y = 0;
  const t = parse(ceq);

  switch (t.prefix) {
    case "4":
      return [[-(2 ** nMax), 2 ** nMax], [0, 0]];
    case "5":
      return [[0, 0], [-(2 ** nMax), 2 ** nMax]];
    case "6":
      return [[0, 0], [0, 0]];
    case "7":
      return [[-(2 ** nMax), 2 ** nMax], [-(2 ** nMax), 2 ** nMax]];
    case "0":
    case "8":
      quad = [1, 1];
      break;
    case "1":
    case "9":
      quad = [1, -1];
      break;
    case "2":
    case "A":
      quad = [-1, 1];
      break;
    case "3":
    case "B":
      quad = [-1, -1];
      break;
  }

  let n = nMax;

  for (const ch of t.hex) {
    const v = parseInt(ch, 16);
    x = (x << 2) | ((v >> 1) & 0b10) | (v & 0b01);
    y = (y << 2) | ((v >> 2) & 0b10) | ((v >> 1) & 0b01);
    n -= 2;
  }

  if (t.b4) {
    const v = parseInt(t.b4, 4);
    x = (x << 1) | (v & 0b01);
    y = (y << 1) | ((v >> 1) & 0b01);
    n--;
  }

  return [
    [quad[0] * x * (2 ** n), quad[0] * (x + 1) * (2 ** n)],
    [quad[1] * y * (2 ** n), quad[1] * (y + 1) * (2 ** n)],
  ];
}

/**
 * Core implementation for mapping a point to a CEQ string.
 * Used by both `centerToCeq` and `ptToCeq`.
 */
function pointToCeqBase(
  c: Point,
  { min = DefaultOptions.min }: Options = DefaultOptions
): string {
  const nMax = 10; // 2^10 = 1024
  let prefix = 0;

  if (c[0] === 0 && c[1] === 0) return "7";
  if (Math.abs(c[0]) > 1024 || Math.abs(c[1]) > 1024) return "f";

  if (Math.sign(c[0]) === -1) prefix |= 0x2;
  if (Math.sign(c[1]) === -1) prefix |= 0x1;

  let nMin = power(min);
  let i: [Int, Int] = [
    Math.abs(Math.round(c[0] / min)) as Int,
    Math.abs(Math.round(c[1] / min)) as Int,
  ];

  if (!(checkIsInt(i[0]) && checkIsInt(i[1]))) return "e";

  // Verify center point alignment
  while (i[0] !== 0 && i[1] !== 0 && (i[0] & 0b1) !== 0b1) {
    i[0] = (i[0] >> 1) as Int;
    i[1] = (i[1] >> 1) as Int;
    nMin++;
  }
  if (i[0] === 0 || (i[1] & 0b1) !== 0b1) {
    throw new Error(`point ${c} is not a center point`);
  }
  nMin++;

  let b4 = "";
  for (let n = nMax - nMin; n > 0; n--) {
    const d = (((i[1] >> n) & 0b1) << 1 | ((i[0] >> n) & 0b1)).toString(4);
    b4 += d;
  }

  let ceq = String(prefix);
  if (b4) {
    let hex;
    [hex, b4] = b4ToHex(b4);
    ceq += hex;
    if (b4) ceq += "." + b4;
  }
  return ceq;
}

/**
 * Convert a point to a CEQ string, enforcing center alignment.
 *
 * @param c Point [x,y]
 * @param opt Options (min/size)
 * @returns CEQ string
 */
export function centerToCeq(c: Point, opt: Options = DefaultOptions): string {
  return pointToCeqBase(c, opt);
}

/**
 * Convert a point to a CEQ string (non-center version).
 *
 * @param c Point [x,y]
 * @param opt Options (min/size)
 * @returns CEQ string
 */
export function ptToCeq(c: Point, opt: Options = DefaultOptions): string {
  return pointToCeqBase(c, opt);
}
