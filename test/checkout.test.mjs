import assert from "node:assert/strict";
import { createDecipheriv } from "node:crypto";
import { describe, it } from "node:test";
import { easyPay } from "@realkal/easy-pay/server";
import { AxiosError } from "axios";
import {
  charge,
  encryptionKey,
  mobile,
  providerRef,
  secretKey,
  transport,
  txRef,
} from "./fixtures.mjs";

describe("hosted checkout", () => {
  it("initializes with JSON, normalizes the phone and returns the merchant reference without reporting settlement", async (t) => {
    const requests = transport(t, {
      body: {
        status: "success",
        data: { checkout_url: "https://checkout.chapa.co/example" },
      },
    });
    const success = t.mock.fn();
    const generate = t.mock.fn(() => txRef);
    const client = new easyPay({
      secretKey,
      generateRefId: generate,
      onSuccess: success,
      callbackUrl: "https://merchant.test/callback",
      returnUrl: "https://merchant.test/return",
    });
    const customization = { title: "My shop" };
    const meta = { invoices: [{ key: "Coffee", value: "1" }] };
    const result = await client.createPayment({
      paymentType: "chapa",
      mobile,
      amount: 100,
      customization,
      meta,
    });
    assert.equal(result.status, "checkout_created");
    assert.equal(result.success, false);
    assert.equal(result.data.txRef, txRef);
    assert.equal(result.data.checkoutUrl, "https://checkout.chapa.co/example");
    assert.equal(success.mock.callCount(), 0);
    assert.equal(generate.mock.callCount(), 1);
    const [request] = requests;
    assert.equal(request.url, "https://api.chapa.co/v1/transaction/initialize");
    assert.equal(request.headers.Authorization, `Bearer ${secretKey}`);
    assert.equal(request.headers.getContentType(), "application/json");
    assert.deepEqual(JSON.parse(request.data), {
      tx_ref: txRef,
      amount: "100",
      currency: "ETB",
      phone_number: "0912345678",
      customization,
      meta,
      callback_url: "https://merchant.test/callback",
      return_url: "https://merchant.test/return",
    });
  });

  it("accepts a hosted checkout without a phone and rejects a missing checkout URL", async (t) => {
    const requests = transport(t, { body: { status: "success", data: {} } });
    const result = await new easyPay({ secretKey }).createPayment({
      paymentType: "chapa",
      amount: 100,
      txRef,
    });
    assert.equal(result.status, "error");
    assert.equal(result.data.txRef, txRef);
    assert.equal(JSON.parse(requests[0].data).phone_number, undefined);
  });
});

describe("direct charges", () => {
  for (const method of [
    "telebirr",
    "cbebirr",
    "ebirr",
    "mpesa",
    "awashbirr",
    "yaya",
    "boa_ussd",
  ]) {
    it(`sends ${method} to the direct-charge API and returns the pending authorization`, async (t) => {
      const requests = transport(t, { body: charge() });
      const success = t.mock.fn();
      const client = new easyPay({ secretKey, onSuccess: success });
      const phone = method === "mpesa" ? "712345678" : mobile;
      const result = await client.createPayment({
        paymentType: method,
        mobile: phone,
        amount: 100,
        txRef,
      });
      assert.deepEqual(result.data, { status: "pending", txRef, providerRef });
      assert.equal(result.success, false);
      assert.equal(success.mock.callCount(), 0);
      assert.equal(requests.length, 1);
      assert.equal(requests[0].headers.Authorization, `Bearer ${secretKey}`);
      assert.equal(
        requests[0].url,
        `https://api.chapa.co/v1/charges?type=${method}`
      );
      assert.deepEqual(Object.fromEntries(requests[0].data), {
        amount: "100",
        currency: "ETB",
        tx_ref: txRef,
        mobile: method === "mpesa" ? "0712345678" : "0912345678",
      });
    });
  }

  it("authorizes an Amole OTP with Chapa's encrypted payload and keeps the order unfulfilled", async (t) => {
    const requests = transport(
      t,
      { body: charge("otp") },
      { body: { message: "Payment is completed", trx_ref: providerRef } }
    );
    const onSuccess = t.mock.fn();
    const client = new easyPay({ secretKey, encryptionKey, onSuccess });
    const challenge = await client.createPayment({
      paymentType: "amole",
      mobile,
      amount: 100,
      txRef,
    });
    assert.equal(challenge.status, "otp_required");
    assert.equal(challenge.data.requestId, "challenge-789");
    const result = await client.authorizePayment({
      ...challenge.data,
      otp: "012345",
    });
    assert.equal(result.status, "awaiting_verification");
    assert.equal(result.success, false);
    assert.equal(onSuccess.mock.callCount(), 0);
    assert.equal(
      requests[1].url,
      "https://api.chapa.co/v1/validate?type=amole"
    );
    assert.equal(requests[1].headers.Authorization, `Bearer ${secretKey}`);
    const fields = Object.fromEntries(requests[1].data);
    assert.deepEqual(Object.keys(fields).sort(), ["client", "reference"]);
    assert.equal(fields.reference, providerRef);
    const cipher = createDecipheriv(
      "des-ede3",
      Buffer.from(encryptionKey),
      null
    );
    const payload = Buffer.concat([
      cipher.update(Buffer.from(fields.client, "base64")),
      cipher.final(),
    ]);
    assert.deepEqual(JSON.parse(payload), {
      requestID: "challenge-789",
      otp: "012345",
    });
  });

  it("stops locally for unavailable methods, invalid inputs and missing OTP keys", async (t) => {
    const requests = transport(t);
    const client = new easyPay({
      secretKey,
      paymentOptions: ["telebirr", "mpesa", "amole"],
    });
    for (const props of [
      { paymentType: "cbebirr", mobile },
      { paymentType: "telebirr", mobile: "0712345678" },
      { paymentType: "telebirr" },
      { paymentType: "mpesa", mobile: "0712345678", amount: 19 },
      { paymentType: "amole", mobile },
      { paymentType: "enat_bank", mobile },
    ]) {
      const result = await client.createPayment({
        txRef,
        amount: 50,
        ...props,
      });
      assert.equal(result.status, "error");
    }
    assert.equal(requests.length, 0);
  });

  it("shows the provider's USSD instructions and preserves an explicit merchant reference", async (t) => {
    const reply = charge();
    reply.data.meta.message = "Approve the payment on your handset.";
    transport(t, { body: reply });
    const generate = t.mock.fn();
    const client = new easyPay({ secretKey, generateRefId: generate });
    const result = await client.createPayment({
      paymentType: "boa_ussd",
      txRef,
      amount: 50,
      mobile,
    });
    assert.equal(result.status, "pending");
    assert.equal(result.message, reply.data.meta.message);
    assert.equal(result.data.txRef, txRef);
    assert.equal(generate.mock.callCount(), 0);
  });

  it("reports rejected OTPs without exposing credentials or triggering settlement", async (t) => {
    transport(t, {
      status: 400,
      body: { status: "failed", message: "Invalid OTP" },
    });
    const onSuccess = t.mock.fn();
    const client = new easyPay({ secretKey, encryptionKey, onSuccess });
    const result = await client.authorizePayment({
      txRef,
      providerRef,
      paymentType: "amole",
      otp: "012345",
    });
    assert.equal(result.status, "error");
    assert.equal(onSuccess.mock.callCount(), 0);
    assert.deepEqual(result.data, { txRef, providerRef });
    assert.ok(!JSON.stringify(result).includes("012345"));
    assert.ok(!JSON.stringify(client).includes(secretKey));
    assert.ok(!JSON.stringify(client).includes(encryptionKey));
  });

  it("keeps the merchant reference on an ambiguous network failure and sends the charge only once", async (t) => {
    const requests = transport(t, new AxiosError("timeout", "ECONNABORTED"));
    const onFailure = t.mock.fn();
    const client = new easyPay({
      secretKey,
      generateRefId: () => "generated-ref",
      onFailure,
    });
    const result = await client.createPayment({
      paymentType: "yaya",
      amount: 50,
      mobile,
    });
    assert.equal(result.status, "unknown");
    assert.equal(result.data.txRef, "generated-ref");
    assert.equal(requests.length, 1);
    assert.equal(onFailure.mock.callCount(), 0);
  });

  it("rejects an unsupported authorization type and retains both references", async (t) => {
    transport(t, { body: charge("portal") });
    const result = await new easyPay({ secretKey }).createPayment({
      paymentType: "awashbirr",
      mobile,
      amount: 100,
      txRef,
    });
    assert.equal(result.status, "error");
    assert.deepEqual(result.data, { txRef, providerRef });
  });
});
