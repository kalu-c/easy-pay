import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { easyPay } from "@realkal/easy-pay/server";
import {
  order,
  providerRef,
  publicKey,
  secretKey,
  settlement,
  transport,
  txRef,
} from "./fixtures.mjs";

describe("server order verification", () => {
  it("matches decimal amounts, returns both references, and provides identical verified callback data", async (t) => {
    const requests = transport(t, {
      body: settlement({ tx_ref: "order/A+B" }),
    });
    const onSuccess = t.mock.fn();
    const result = await new easyPay({
      secretKey,
      onSuccess,
    }).verifyTransaction("order/A+B", order);
    assert.equal(result.success, true);
    assert.equal(result.status, "verified");
    assert.deepEqual(result.data, {
      status: "verified",
      txRef: "order/A+B",
      providerRef,
      amount: "120.5",
      createdAt: "2025-01-02T10:00:00Z",
      currency: "ETB",
      mode: "test",
    });
    assert.deepEqual(onSuccess.mock.calls[0].arguments, [result.data]);
    assert.equal(
      requests[0].url,
      "https://api.chapa.co/v1/transaction/verify/order%2FA%2BB"
    );
    assert.equal(requests[0].headers.Authorization, `Bearer ${secretKey}`);
  });

  for (const [field, value] of Object.entries({
    tx_ref: "another-order",
    amount: "120.49",
    currency: "USD",
    mode: "live",
    reference: "",
    created_at: null,
  })) {
    it(`rejects a mismatched or missing ${field}`, async (t) => {
      transport(t, { body: settlement({ [field]: value }) });
      const onSuccess = t.mock.fn();
      const result = await new easyPay({
        secretKey,
        onSuccess,
      }).verifyTransaction(txRef, order);
      assert.equal(result.status, "error");
      assert.equal(result.success, false);
      assert.equal(onSuccess.mock.callCount(), 0);
    });
  }

  for (const [name, reply, status] of [
    [
      "pending nested status",
      { body: settlement({ status: "pending" }) },
      "pending",
    ],
    [
      "failed nested status",
      { body: settlement({ status: "failed" }) },
      "failed",
    ],
    [
      "failed API response",
      { body: { ...settlement(), status: "failed" } },
      "error",
    ],
    [
      "missing payment data",
      { body: { status: "success", data: null } },
      "error",
    ],
    [
      "not yet paid",
      { status: 404, body: { message: "Payment not paid yet", data: null } },
      "pending",
    ],
    [
      "unknown transaction",
      {
        status: 404,
        body: {
          message: "Invalid transaction or Transaction not found",
          data: null,
        },
      },
      "error",
    ],
    ["provider unavailable", { status: 503, body: {} }, "unknown"],
  ]) {
    it(`handles ${name} without granting value`, async (t) => {
      transport(t, reply);
      const onSuccess = t.mock.fn();
      const onFailure = t.mock.fn();
      const result = await new easyPay({
        secretKey,
        onSuccess,
        onFailure,
      }).verifyTransaction(txRef, order);
      assert.equal(result.status, status);
      assert.equal(result.success, false);
      assert.equal(onSuccess.mock.callCount(), 0);
      assert.equal(
        onFailure.mock.callCount(),
        status === "failed" || status === "error" ? 1 : 0
      );
    });
  }

  it("requires the server secret and stored order expectations before lookup", async (t) => {
    const requests = transport(t);
    for (const [options, expected] of [
      [{ publicKey }, order],
      [{ secretKey }, undefined],
      [{ secretKey }, { amount: "120.50" }],
      [{ secretKey }, { ...order, amount: "invalid" }],
    ]) {
      const result = await new easyPay(options).verifyTransaction(
        txRef,
        expected
      );
      assert.equal(result.status, "error");
    }
    assert.equal(requests.length, 0);
  });

  it("never converts a merchant callback exception into a failed payment", async (t) => {
    transport(t, { body: settlement() });
    const onFailure = t.mock.fn();
    const client = new easyPay({
      secretKey,
      onSuccess() {
        throw new Error("merchant callback error");
      },
      onFailure,
    });
    await assert.rejects(
      client.verifyTransaction(txRef, order),
      /merchant callback error/
    );
    assert.equal(onFailure.mock.callCount(), 0);
    assert.equal(client.isLoading, false);
  });

  it("tracks simultaneous lookups independently", async (t) => {
    let resolveFirst;
    transport(
      t,
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      { body: settlement({ status: "pending" }) }
    );
    const client = new easyPay({ secretKey });
    const first = client.verifyTransaction(txRef, order);
    const second = await client.verifyTransaction(txRef, order);
    assert.equal(second.status, "pending");
    assert.equal(client.isLoading, true);
    resolveFirst({ body: settlement() });
    assert.equal((await first).status, "verified");
    assert.equal(client.isLoading, false);
  });
});
