/**
 * Error type for invalid CEQ codes.
 */
export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

export interface ParsedCEQ {
  ceq: string;
  prefix: string;
  scheme: string;
  hex: string;
  b4: string;
  quad: [number, number];
}

export interface Options {
  min?: number;
  size?: number;
}

const DefaultOptions: Required<Options> = {
  min: 0.125,
  size: 10
}

/**
 * Get Power of grid size, throw error if not valid
 */
export const power = (n: number): number => {
  if (n > 0 && Number.isInteger(Math.log2(n))) return Math.log2(n);
  throw new Error(`Grid size ${n} invalid, must be power of two`);
};


/**
 * Parse a CEQ string into its components.
 */
export function parse(ceq: string): ParsedCEQ {
  const q: ParsedCEQ = {
    ceq: "",
    prefix: "",
    scheme: "",
    hex: "",
    b4: "",
    quad: [0, 0],
  };

  const re =
	/^(.*[:/])?(([7EF])|([012389AB])([0-9,A-F]*)(\.([0-3]*))?)$/i;
  const m = ceq.match(re);
  if (!m) throw new ParseError(`${ceq} not a valid CEQ code`);

  q.scheme = m[1] || "";
  q.prefix = (m[4] || m[2]).toLowerCase();
  q.hex = (m[5] || "").toLowerCase();
  q.b4 = m[7] || "";

  if (m[4]) {
    const p = parseInt(m[4], 10);
    q.quad = [(p & 0x02) ? -1 : 1, (p & 0x01) ? -1 : 1];
  }

  if (q.b4 && q.b4.length > 1) [q.hex, q.b4] = b4_to_hex(q.b4);

  q.ceq = q.scheme + q.prefix + q.hex;
  if (q.b4) q.ceq += "." + q.b4;

  return q;
}

/**
 * Convert base-4 string to hex + leftover b4 digits.
 */
function b4_to_hex(b4: string): [string, string] {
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
 * Check whether a CEQ string is valid.
 */
export function isvalid(ceq: string): boolean {
  try {
    parse(ceq);
    return true;
  } catch {
    return false;
  }
}

/**
 * Return canonical CEQ string.
 */
export function canonical(ceq: string): string {
  return parse(ceq).ceq;
}

/**
 * Compute CEQ axis strings.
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

  if (t.hex) {
    for (let i = 0; i < t.hex.length; i++) {
      const v = parseInt(t.hex.charAt(i), 16);
      x += (v & 0b0101).toString(16);
      y += (v & 0b1010).toString(16);
    }
  }

  if (t.b4) {
    const v = parseInt(t.b4, 4);
    x += "." + (v & 0b01).toString(4);
    y += "." + (v & 0b10).toString(4);
  }

  return [x.toLowerCase(), y.toLowerCase()];
}

/**
 * Compute bounding box for a CEQ code.
 */
export function bounds(
  ceq: string
): [[number, number], [number, number]] {
  const n_max = 10;
  let x = 0;
  let y = 0;
  const t = parse(ceq);

  if (!t) return [[0, 0], [0, 0]];

  let quad: [number, number] = [0, 0];
  switch (t.prefix) {
    case "4":
      return [[-(2 ** n_max), 2 ** n_max], [0, 0]];
    case "5":
      return [[0, 0], [-(2 ** n_max), 2 ** n_max]];
    case "6":
      return [[0, 0], [0, 0]];
    case "7":
      return [[-(2 ** n_max), 2 ** n_max], [-(2 ** n_max), 2 ** n_max]];
    case "0":
    case "8":
      quad = [1, 1];
      break;
    case "1":
    case "9":
      quad = [1, -1];
      break;
    case "2":
    case "a":
      quad = [-1, 1];
      break;
    case "3":
    case "b":
      quad = [-1, -1];
      break;
  }

  let n = n_max;
  if (t.hex) {
    for (let i = 0; i < t.hex.length; i++) {
      const v = parseInt(t.hex.charAt(i), 16);
      x = (x << 2) | ((v >> 1) & 0b10) | (v & 0b01);
      y = (y << 2) | ((v >> 2) & 0b10) | ((v >> 1) & 0b01);
      n -= 2;
    }
  }

  if (t.b4) {
    const v = parseInt(t.b4, 4);
    x = (x << 1) | (v & 0b01);
    y = (y << 1) | ((v >> 1) & 0b01);
    n--;
  }

  return [
    [quad[0] * x * 2 ** n, quad[0] * (x + 1) * 2 ** n],
    [quad[1] * y * 2 ** n, quad[1] * (y + 1) * 2 ** n],
  ];
}

/**
 * Convert a point to a CEQ string.
 *
 * @param c Point [x, y]
 * @param opt Options (min/size)
 * @param centerAligned Whether the point should be aligned to the CEQ center. Default: true
 * @returns CEQ string
 */
export function pointToCeq( c: [number, number], opt: Options = DefaultOptions, centerAligned = true ): string {
  const min = opt.min ?? DefaultOptions.min;
  const n_max = opt.size ?? DefaultOptions.size;

  if (c[0] === 0 && c[1] === 0) return "7";
  if (Math.abs(c[0]) > 1024 || Math.abs(c[1]) > 1024) return "f";

  let prefix = 0;
  if (Math.sign(c[0]) === -1) prefix |= 0x2;
  if (Math.sign(c[1]) === -1) prefix |= 0x1;

  let n_min = power(min);
  let i: [number, number] = [
    Math.abs(Math.round(c[0] / min)),
    Math.abs(Math.round(c[1] / min)),
  ];
  console.log(c);
  console.log(i);

  if (!(Number.isInteger(i[0]) && Number.isInteger(i[1]))) return "e";

  if (centerAligned) {
    while (i[0] !== 0 && i[1] !== 0 && (i[0] & 0b1) !== 0b1) {
      i[0] >>= 1;
      i[1] >>= 1;
      n_min++;
    }

    if (i[0] === 0 || (i[1] & 0b1) !== 0b1)
      throw new Error(`point ${c} is not a center point`);

    n_min++;
  }

  let b4 = "";
  for (let n = n_max - n_min; n > 0; n--) {
    const d = (((i[1] >> n) & 0b1) << 1 | ((i[0] >> n) & 0b1)).toString(4);
    b4 += d;
  }

  let ceq = String(prefix);
  if (b4) {
    let hex: string;
    [hex, b4] = b4_to_hex(b4);
    ceq += hex;
    if (b4) ceq += "." + b4;
  }

  return ceq;
}

/** Aliases for backward compatibility */
export const center_to_ceq = (c: [number, number], opt?: Options) =>
  pointToCeq(c, opt, true);
export const pt_to_ceq = (c: [number, number], opt?: Options) =>
  pointToCeq(c, opt, false);

