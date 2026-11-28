import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";
import { easyPay } from "../dist/index.js";
import {
  charge,
  mobile,
  providerRef,
  publicKey,
  transport,
  txRef,
} from "./fixtures.mjs";

describe("public-key inline checkout", () => {
  it("retains both references after exhausting pending polls, then resumes without charging again", async (t) => {
    const waiting = {
      body: { status: "success", data: { status: "pending" } },
    };
    const requests = transport(t, { body: charge() }, waiting, waiting, {
      body: { status: "success", data: { status: "success" } },
    });
    const onSuccess = t.mock.fn(),
      onFailure = t.mock.fn();
    const client = new easyPay({
      publicKey,
      maxRetry: 2,
      retryDelay: 0,
      onSuccess,
      onFailure,
      generateRefId: () => txRef,
    });
    const created = await client.createPayment({
      paymentType: "telebirr",
      mobile,
      amount: 25,
      meta: { order: 1 },
    });
    assert.equal(created.status, "pending");
    assert.deepEqual(created.data, { status: "pending", txRef, providerRef });
    const confirmed = await client.verifyPayment(
      providerRef,
      "telebirr",
      txRef
    );
    assert.equal(confirmed.status, "awaiting_verification");
    assert.equal(confirmed.success, false);
    assert.equal(requests[0].data.get("meta"), '{"order":1}');
    assert.equal(requests[0].data.get("payment_method"), "telebirr");
    assert.deepEqual(
      requests.map((r) => r.url.split("/").pop()),
      ["charge", "validate", "validate", "validate"]
    );
    for (const request of requests)
      assert.equal(request.headers.Authorization, `Bearer ${publicKey}`);
    for (const request of requests.slice(1))
      assert.equal(request.data.get("reference"), providerRef);
    assert.equal(onFailure.mock.callCount(), 0);
    assert.equal(onSuccess.mock.callCount(), 0);
  });

  it("reports an explicit inline decline exactly once and keeps provider references distinct", async (t) => {
    transport(t, { body: { status: "success", data: { status: "failed" } } });
    const onFailure = t.mock.fn();
    const result = await new easyPay({ publicKey, onFailure }).verifyPayment(
      providerRef,
      "telebirr"
    );
    assert.equal(result.status, "failed");
    assert.deepEqual(result.data, { providerRef });
    assert.equal(onFailure.mock.callCount(), 1);
  });

  it("rejects restricted methods and server operations before sending a request", async (t) => {
    const requests = transport(t);
    const client = new easyPay({ publicKey, paymentOptions: ["mpesa"] });
    assert.equal(
      (await client.verifyPayment(providerRef, "telebirr")).status,
      "error"
    );
    for (const paymentType of ["awashbirr", "chapa"]) {
      const result = await new easyPay({ publicKey }).createPayment({
        paymentType,
        mobile,
        amount: 100,
      });
      assert.equal(result.status, "error");
    }
    assert.equal(requests.length, 0);
  });
});

describe("package boundaries", () => {
  it("resolves a public-only root and blocks the server subpath in browser and React Native builds", () => {
    for (const condition of ["browser", "react-native"]) {
      execFileSync(process.execPath, [
        `--conditions=${condition}`,
        "--input-type=module",
        "-e",
        `
				import assert from "node:assert/strict";
				import { easyPay } from "@realkal/easy-pay";
				const client = new easyPay({ publicKey: "CHAPUBK_TEST-fixture" });
				assert.equal(client.verifyTransaction, undefined);
				assert.throws(() => new easyPay({ publicKey: "CHAPUBK_TEST-fixture", secretKey: "CHASECK_TEST-fixture" }), /backend/);
				await assert.rejects(import("@realkal/easy-pay/server"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
			`,
      ]);
    }
  });

  it("supports both Node module entry points for existing consumers", async () => {
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    for (const path of ["@realkal/easy-pay", "@realkal/easy-pay/server"]) {
      assert.equal(
        typeof (await import(path)).easyPay.prototype.verifyTransaction,
        "function"
      );
      assert.equal(
        typeof require(path).easyPay.prototype.verifyTransaction,
        "function"
      );
    }
  });
});
