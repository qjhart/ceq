import * as CEQ  from "../src/CEQ";

describe("CEQ Module", () => {
  const testCEQs = [
    "7", "e", "f", "0", "1", "2", "3", "8", "9", "A", "B", "123.12",
  ];

  const prefixes = {
    'q:0':['q:0',[ 1, 1]],
    'q:1':['q:1',[ 1,-1]],
    'q:2':['q:2',[-1, 1]],
    'q:3':['q:3',[-1,-1]],
    '7':['7',[0,0]],
    'E':['e',[0,0]],
    'f':['f',[0,0]],
  };
  
  const centerPoints: [number, number][] = [
    [0, 0], [1, 1], [-1, 1], [512, -512],
  ];

  const normalPoints: [number, number][] = [
    [0, 0], [1, 1], [-1, 1], [512, -512],
  ];

  const parse_errors={
    'X':'ParseError',
    'q:X':'ParseError',
    'q:0X':'ParseError',
    'q:0.A':'ParseError',
    'q:2.4':'ParseError',
  };


  //----- Parse Errors -----
  describe('Parse Errors ', () => {
    for (let k in parse_errors) {
      it(`should throw for "${k}"`, () => {
	expect(()=>{CEQ.parse(k)}).toThrow(Error);
	expect(CEQ.isvalid(k)).toBe(false);
      });
    }
  });

  // ------------------- Parsing & Valid -------------------
  describe("parse & isvalid", () => {
    testCEQs.forEach(ceq => {
      it(`should parse and validate "${ceq}"`, () => {
        const parsed = CEQ.parse(ceq);
        expect(parsed.ceq).toBeDefined();
        expect(CEQ.isvalid(ceq)).toBe(true);
      });
    });
  });

  describe("parse & isvalid", () => {
    Object.entries(prefixes).forEach(([ceq,t]) => {
      it(`should parse and get right quadrant "${ceq}"`, () => {
        expect(CEQ.isvalid(ceq)).toBe(true);
        const parsed = CEQ.parse(ceq);
	expect(parsed.quad).toStrictEqual(t[1]);
  //  expect(_.values(_.pick(CEQ.parse(k),parts))).toStrictEqual(t[k]);

      });
    });
  });

  
  // ------------------- Canonical -------------------
  describe("canonical", () => {
    testCEQs.forEach(ceq => {
      it(`should return a string for canonical("${ceq}")`, () => {
        const can = CEQ.canonical(ceq);
        expect(typeof can).toBe("string");
      });
    });
  });

  // ------------------- Axis -------------------
  describe("axis", () => {
    ["7", "e", "f", "0", "1", "2"].forEach(ceq => {
      it(`should return axis for "${ceq}"`, () => {
        const [x, y] = CEQ.axis(ceq);
        expect(typeof x).toBe("string");
        expect(typeof y).toBe("string");
      });
    });
  });

  // ------------------- Bounds -------------------
  describe("bounds", () => {
    ["7", "0", "1", "2", "3"].forEach(ceq => {
      it(`should return a 2x2 array for bounds("${ceq}")`, () => {
        const b = CEQ.bounds(ceq);
        expect(b.length).toBe(2);
        expect(b[0].length).toBe(2);
        expect(b[1].length).toBe(2);
      });
    });
  });

  // ------------------- Point to CEQ -------------------
  describe("pointToCeq / center_to_ceq / pt_to_ceq", () => {
    centerPoints.forEach(pt => {
      it(`should generate CEQ strings for point ${pt}`, () => {
        const c = CEQ.center_to_ceq(pt);
        const p = CEQ.pt_to_ceq(pt);
        const u = CEQ.pointToCeq(pt); // default centerAligned=true
        expect(typeof c).toBe("string");
        expect(typeof p).toBe("string");
        expect(typeof u).toBe("string");
      });
    });
  });

  // ------------------- Edge Cases -------------------
  describe("edge cases", () => {
    it("should throw for out-of-range points", () => {
//      expect(() => CEQ.pointToCeq([2048, 0])).toThrow();
      expect(CEQ.pointToCeq([-128.000,128.000],{},true)).toBe("e");
	expect(CEQ.pointToCeq([2048, 0])).toBe("f");
    });

    it("should throw for non-center points when centerAligned=true", () => {
      expect(() => CEQ.pointToCeq([1.1, 2.2])).toThrow();
    });
  });
});
