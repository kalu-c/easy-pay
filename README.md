# EasyPay

Use your own checkout to collect an Ethiopian mobile number, start a Chapa payment, and show its progress. A Node.js backend initiates direct charges and verifies the order. The customer approves a handset prompt or enters a provider-issued OTP in your checkout.

[Documentation and checkout preview](https://easypay.kalu.dev)

The server and OTP examples below describe the upcoming major release. The published 1.x package uses the original API.

```sh
# Published 1.x SDK
npm install @realkal/easy-pay@1

# From a checkout of the SDK that includes src/server.ts
pnpm install --frozen-lockfile
pnpm run build
npm pack
```

To use the source preview in an application, install the generated tarball with `npm install /path/to/the-generated-package.tgz`.

## Payment methods

| `paymentType` | Customer experience | Entry point |
| --- | --- | --- |
| `telebirr`, `cbebirr`, `ebirr`, `mpesa` | Mobile provider approval | Server direct charge or public-key inline |
| `awashbirr`, `yaya`, `boa_ussd` | Mobile provider approval | Server direct charge |
| `amole` | Enter the OTP in your checkout | Server direct charge with an encryption key |
| `chapa` | Open the returned Chapa checkout URL | Server hosted checkout |

The direct-charge response determines which authorization step to display. Chapa describes Direct Charge as designed for physical stores and integrated ERP software. Confirm access for your merchant account before offering these methods in production. Enat Bank requires a separate portal window. Cards and other hosted methods are available through Chapa checkout according to the merchant account. [Direct charge](https://developer.chapa.co/charge/initiate-payments) · [Authorization](https://developer.chapa.co/charge/authorize-payments) · [Supported payments](https://developer.chapa.co/payment-methods)

## Custom checkout

### 1. Start the charge on your backend

Import the server client from your Node.js backend. Keep the secret key and the optional OTP encryption key in server environment variables. The browser or mobile app submits an order ID, selected method and phone number to your authenticated backend.

```ts
import { easyPay } from "@realkal/easy-pay/server";

const payments = new easyPay({
  secretKey: process.env.CHAPA_SECRET_KEY!,
  encryptionKey: process.env.CHAPA_ENCRYPTION_KEY,
  paymentOptions: ["telebirr", "mpesa", "awashbirr", "yaya", "boa_ussd", "amole"],
});

// order is loaded by your backend for the authenticated customer.
// Persist one unique merchant txRef per payment attempt before contacting Chapa.
const result = await payments.createPayment({
  txRef: order.txRef,
  amount: order.totalETB,
  paymentType: selectedMethod,
  mobile: customerPhone,
});
```

For `pending`, show the provider’s `result.message` as plain text, ask the customer to approve on their phone, and have your checkout check your backend for the order status. For `otp_required`, save `result.data` with the order on the backend and show an OTP field. For `unknown`, look up the existing attempt by its merchant reference before initiating another charge.

### 2. Submit an OTP when requested

Load the challenge saved for that customer and order. Accept only the OTP from the form. Keep it as a string to preserve leading zeros.

```ts
const result = await payments.authorizePayment({
  ...order.savedChallenge,
  otp: submittedOtp,
});
```

The SDK encrypts the OTP and Chapa's request ID, when present, with the merchant encryption key. An accepted authorization returns `awaiting_verification`. [Chapa encryption](https://developer.chapa.co/charge/encryption)

### 3. Verify and fulfill the order once

Use the same backend verification logic for a signed webhook, a hosted callback, or your checkout's status request. Load the order and payment attempt from your database. Supply the amount, currency, and mode saved by the backend.

```ts
const result = await payments.verifyTransaction(order.txRef, {
  amount: order.totalETB, // number or decimal string, e.g. "120.50"
  currency: "ETB",
  mode: order.paymentMode, // "test" or "live"
});

if (result.status === "verified") {
  // Run the order transition and fulfillment event in one database transaction.
  await recordVerifiedPayment(order.id, result.data);
}
```

For example, `recordVerifiedPayment` can use the following PostgreSQL statement. Give the payment-attempt reference a unique constraint. The conditional update claims the order once, including when a webhook and a polling request arrive together. Deliver the queued event with the order ID as its idempotency key.

```sql
WITH paid AS (
  UPDATE orders
     SET payment_status = 'paid', provider_ref = $3
   WHERE id = $1 AND tx_ref = $2 AND payment_status = 'pending'
   RETURNING id
)
INSERT INTO fulfillment_outbox (order_id)
SELECT id FROM paid;
```

Bind the order ID, verified merchant `txRef`, and verified `providerRef` to the three parameters. Keep price and currency fixed for the lifetime of each attempt. Repeated calls to `verifyTransaction` can return the same verified payment and invoke `onSuccess` again. The database transition owns fulfillment. [Chapa verification](https://developer.chapa.co/integrations/verify-payments) · [Webhook authentication and idempotency](https://developer.chapa.co/integrations/webhooks)

## Hosted checkout

```ts
import { easyPay } from "@realkal/easy-pay/server";

const payments = new easyPay({
  secretKey: process.env.CHAPA_SECRET_KEY!,
  callbackUrl: "https://shop.example/payments/callback",
  returnUrl: "https://shop.example/orders",
});

const result = await payments.createPayment({
  paymentType: "chapa",
  txRef: order.txRef,
  amount: order.totalETB,
  customization: { title: "My shop" },
  meta: { payment_reason: "Order payment" },
});

if (result.status === "checkout_created") {
  // Return this URL to your frontend to open Chapa's hosted checkout.
  const checkoutUrl = result.data.checkoutUrl;
}
```

Hosted checkout sends JSON and supports optional email, first and last name, phone number, metadata, and customization. If your merchant category requires a phone, supply it. The SDK normalizes supported Ethiopian numbers to the ten-digit local format. Direct and inline requests forward supplied metadata and customization as form fields. Chapa documents receipt and checkout customization for hosted checkout. [Hosted checkout](https://developer.chapa.co/integrations/accept-payments)

## Browser and mobile inline checkout

```ts
import { easyPay } from "@realkal/easy-pay";

const inline = new easyPay({ publicKey: chapaPublicKey, maxRetry: 3, retryDelay: 3 });
const result = await inline.createPayment({
  paymentType: "telebirr", amount: order.totalETB, mobile: customerPhone, txRef: order.txRef,
});
```

Use a reference issued by your backend. Inline checkout polls the public-key endpoint. When the provider reports success, the SDK returns `awaiting_verification`. Ask your backend to verify the order. A polling timeout returns `pending` with both references. Resume polling with `inline.verifyPayment(providerRef, method, txRef)`. [Chapa Inline security guidance](https://developer.chapa.co/integrations/inline-js)

## Results and migration from 1.x

| `result.status` | Meaning |
| --- | --- |
| `checkout_created` | Open `data.checkoutUrl` for hosted checkout. |
| `otp_required` | Save the challenge server-side and prompt for an OTP. |
| `pending` | The payment is still waiting for confirmation. |
| `awaiting_verification` | Authorization or inline polling completed. Verify on the backend. |
| `verified` | Server verification matched the stored order. This is the only result with `success: true`. |
| `failed` | The provider reported a failed or cancelled payment. |
| `unknown` | A transport or transient provider error left the outcome uncertain. Reconcile the existing reference. |
| `error` | The operation failed validation, configuration, lookup, or verification checks. Inspect `message`. |

- Switch on `result.status` in existing `createPayment` callers. Hosted initialization and public-key callbacks no longer signal settlement.
- Pass stored expectations as the second argument to `verifyTransaction(txRef, expected)`. Verified data includes `amount`, `currency`, `mode`, `createdAt`, the merchant `txRef` and the separate Chapa `providerRef`.
- The root Node import remains available. A Node client with a secret key uses the Direct Charge API for mobile payments. A public-key-only client retains the original four inline methods. Deploy browser and native clients with the public key only.
- `paymentOptions` restricts initiation and inline or OTP authorization. An explicit `txRef` takes precedence over `generateRefId()`. The default generates a Nano ID. `maxRetry` counts inline polling attempts, and `retryDelay` is in seconds.
- `onSuccess` runs only after backend verification. `onFailure` reports a failed payment or SDK operation. Pending and unknown outcomes retain the reference for reconciliation. Callback exceptions propagate to the caller.

## Tests

Run `npm test` to build the package and exercise hosted, direct, OTP, inline, and verification flows with mocked Chapa responses. Run `npm run lint` for TypeScript checks. Chapa provides test-mode numbers for supported providers. [Chapa test numbers](https://developer.chapa.co/test/testing-mobile)

## License

MIT © Endekalu Zemenu
