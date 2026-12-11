import { parseRate } from "@cuadre/shared-kernel";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyInboundMovement,
  applyOutboundMovement,
  convertLineCostToUsdMinor,
  deriveAverageCostUsdMinor,
  EMPTY_STOCK_POSITION,
  type StockPosition,
} from "./weighted-average.ts";

describe("ADR-007 weighted average cost in USD", () => {
  it("matches the ADR-007 example: 10 units @ $5.00 + 10 units @ $7.00 -> $6.00 average", () => {
    const first = applyInboundMovement(EMPTY_STOCK_POSITION, {
      quantityMilli: 10_000n,
      totalCostUsdMinor: 5_000n,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.averageCostUsdMinor).toBe(500n);

    const second = applyInboundMovement(first.value.next, {
      quantityMilli: 10_000n,
      totalCostUsdMinor: 7_000n,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.next.onHandMilli).toBe(20_000n);
    expect(second.value.next.totalValueUsdMinor).toBe(12_000n);
    expect(second.value.averageCostUsdMinor).toBe(600n);
  });

  it("converts VES goods receipt subtotal at frozen rate", () => {
    const rateRes = parseRate("40.00000000");
    expect(rateRes.ok).toBe(true);
    if (!rateRes.ok) return;

    // Bs. 1.000,00 (100000 minor) / 40 = $25.00 (2500 minor)
    const usdCost = convertLineCostToUsdMinor(100_000n, "VES", rateRes.value);
    expect(usdCost).toEqual({ ok: true, value: 2_500n });
  });

  it("rejects outbound larger than OnHand with INSUFFICIENT_STOCK", () => {
    const res = applyOutboundMovement(
      { onHandMilli: 5_000n, totalValueUsdMinor: 2_500n },
      { quantityMilli: 5_001n },
    );
    expect(res).toEqual({ ok: false, error: "INSUFFICIENT_STOCK" });
  });

  it("property: emptying stock always yields exactly 0 value with zero drift", () => {
    const opArb = fc.array(
      fc.oneof(
        fc.record({
          kind: fc.constant("in" as const),
          qtyMilli: fc.bigInt({ min: 1n, max: 500_000n }),
          costMinor: fc.bigInt({ min: 1n, max: 10_000_000n }),
        }),
        fc.record({
          kind: fc.constant("out" as const),
          fractionPermille: fc.integer({ min: 1, max: 1000 }),
        }),
      ),
      { minLength: 1, maxLength: 30 },
    );

    fc.assert(
      fc.property(opArb, (ops) => {
        let pos: StockPosition = EMPTY_STOCK_POSITION;
        let totalInCost = 0n;
        let totalOutCost = 0n;

        for (const op of ops) {
          if (op.kind === "in") {
            const res = applyInboundMovement(pos, {
              quantityMilli: op.qtyMilli,
              totalCostUsdMinor: op.costMinor,
            });
            expect(res.ok).toBe(true);
            if (!res.ok) return;
            pos = res.value.next;
            totalInCost += res.value.totalCostUsdMinor;
          } else if (pos.onHandMilli > 0n) {
            const outQty = (pos.onHandMilli * BigInt(op.fractionPermille)) / 1000n;
            if (outQty <= 0n) continue;
            const res = applyOutboundMovement(pos, { quantityMilli: outQty });
            expect(res.ok).toBe(true);
            if (!res.ok) return;
            pos = res.value.next;
            totalOutCost += res.value.totalCostUsdMinor;
          }
          // Non-negativity invariant
          expect(pos.onHandMilli).toBeGreaterThanOrEqual(0n);
          expect(pos.totalValueUsdMinor).toBeGreaterThanOrEqual(0n);
          // Conservation of value invariant
          expect(totalInCost - totalOutCost).toBe(pos.totalValueUsdMinor);
        }

        // Now empty remaining stock completely
        if (pos.onHandMilli > 0n) {
          const emptyRes = applyOutboundMovement(pos, { quantityMilli: pos.onHandMilli });
          expect(emptyRes.ok).toBe(true);
          if (!emptyRes.ok) return;
          pos = emptyRes.value.next;
          totalOutCost += emptyRes.value.totalCostUsdMinor;
        }

        expect(pos.onHandMilli).toBe(0n);
        expect(pos.totalValueUsdMinor).toBe(0n);
        expect(deriveAverageCostUsdMinor(pos)).toBe(0n);
        expect(totalInCost).toBe(totalOutCost);
      }),
    );
  });

  it("property: outbound > onHand always fails with INSUFFICIENT_STOCK", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 1_000_000n }),
        fc.bigInt({ min: 0n, max: 10_000_000n }),
        fc.bigInt({ min: 1n, max: 1_000_000n }),
        (onHandMilli, totalValueUsdMinor, extra) => {
          const res = applyOutboundMovement(
            { onHandMilli, totalValueUsdMinor },
            { quantityMilli: onHandMilli + extra },
          );
          expect(res).toEqual({ ok: false, error: "INSUFFICIENT_STOCK" });
        },
      ),
    );
  });

  it("uses current weighted average cost on partial outbound and consumes exact remaining value on empty", () => {
    // 3 units for $10.00 ($3.3333... each)
    const start: StockPosition = { onHandMilli: 3_000n, totalValueUsdMinor: 1_000n };

    const out1 = applyOutboundMovement(start, { quantityMilli: 1_000n });
    expect(out1.ok).toBe(true);
    if (!out1.ok) return;
    expect(out1.value.unitCostUsdMinor).toBe(333n);
    expect(out1.value.totalCostUsdMinor).toBe(333n);
    expect(out1.value.next).toEqual({ onHandMilli: 2_000n, totalValueUsdMinor: 667n });

    const out2 = applyOutboundMovement(out1.value.next, { quantityMilli: 1_000n });
    expect(out2.ok).toBe(true);
    if (!out2.ok) return;
    expect(out2.value.unitCostUsdMinor).toBe(334n);
    expect(out2.value.totalCostUsdMinor).toBe(334n);
    expect(out2.value.next).toEqual({ onHandMilli: 1_000n, totalValueUsdMinor: 333n });

    const out3 = applyOutboundMovement(out2.value.next, { quantityMilli: 1_000n });
    expect(out3.ok).toBe(true);
    if (!out3.ok) return;
    expect(out3.value.totalCostUsdMinor).toBe(333n);
    expect(out3.value.next).toEqual(EMPTY_STOCK_POSITION);
    expect(out3.value.averageCostUsdMinor).toBe(0n);
    expect(
      out1.value.totalCostUsdMinor + out2.value.totalCostUsdMinor + out3.value.totalCostUsdMinor,
    ).toBe(1_000n);
  });

  it("rejects zero or negative outbound quantity with INVALID_QUANTITY", () => {
    const start: StockPosition = { onHandMilli: 5_000n, totalValueUsdMinor: 2_500n };
    expect(applyOutboundMovement(start, { quantityMilli: 0n })).toEqual({
      ok: false,
      error: "INVALID_QUANTITY",
    });
    expect(applyOutboundMovement(start, { quantityMilli: -1_000n })).toEqual({
      ok: false,
      error: "INVALID_QUANTITY",
    });
  });
});
