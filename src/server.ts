import { createCipheriv } from "node:crypto";
import axios from "axios";
import z from "zod";
import {
  apiUrl,
  awaitingVerification,
  chargeForm,
  failed,
  requestConfig,
  PaymentClient,
  pending,
} from "./core/easy-pay";
import {
  expectedPayment,
  minorUnits,
  otpAuthorization,
  secretKeySchema,
  transactionRef,
  verifiedDetails,
  type EasyPaymentProps,
  type EasyPayResponse,
  type ExpectedPayment,
  type OtpChallenge,
  type Payment,
  type PaymentRefs,
  type VerifiedPayment,
} from "./types/index";

export type {
  EasyPaymentProps,
  CreatePaymentProps,
  EasyPayResponse,
  DirectMethod,
  PaymentMethod,
  ExpectedPayment,
  OtpChallenge,
  VerifiedPayment,
} from "./types/index";

/** Server-side checkout, authorization and order verification. */
export class easyPay extends PaymentClient {
  readonly #secretKey?: string;
  readonly #encryptionKey?: string;

  constructor({ secretKey, encryptionKey, ...options }: EasyPaymentProps) {
    super(options);
    if (
      (secretKey || encryptionKey) &&
      (typeof window !== "undefined" ||
        typeof process === "undefined" ||
        !process.versions?.node)
    ) {
      throw new Error("Configure Chapa secrets only on your backend");
    }
    if (!secretKey && !options.publicKey)
      throw new Error("A Chapa API key is required");
    this.#secretKey = secretKeySchema.optional().parse(secretKey);
    if (
      encryptionKey !== undefined &&
      Buffer.byteLength(encryptionKey, "utf8") !== 24
    ) {
      throw new Error("Chapa requires a 24-byte encryption key");
    }
    this.#encryptionKey = encryptionKey;
  }

  private authorization() {
    if (!this.#secretKey)
      throw new Error("This operation requires a server-side Chapa secret key");
    return requestConfig(this.#secretKey);
  }

  protected override async initiate(
    payment: Payment,
    refs: PaymentRefs
  ): Promise<EasyPayResponse> {
    if (!this.#secretKey) return super.initiate(payment, refs);
    const { txRef, paymentType } = payment;
    if (paymentType === "chapa") {
      const { data } = await axios.post(
        `${apiUrl}/transaction/initialize`,
        {
          tx_ref: txRef,
          amount: payment.amount,
          currency: "ETB",
          phone_number: payment.mobile,
          first_name: payment.first_name,
          last_name: payment.last_name,
          email: payment.email,
          customization: payment.customization,
          meta: payment.meta,
          callback_url: this.options.callbackUrl,
          return_url: this.options.returnUrl,
        },
        this.authorization()
      );
      if (data?.status !== "success")
        throw new Error("Chapa could not initialize hosted checkout");
      const checkoutUrl = z
        .url({ protocol: /^https$/ })
        .parse(data.data?.checkout_url);
      return {
        success: false,
        status: "checkout_created",
        message: "Checkout is ready",
        data: { status: "checkout_created", txRef, checkoutUrl },
      };
    }

    if (paymentType === "amole" && !this.#encryptionKey)
      throw new Error("Amole OTP authorization requires an encryption key");
    const { data } = await axios.post(
      `${apiUrl}/charges?type=${paymentType}`,
      chargeForm(payment),
      this.authorization()
    );
    if (data?.status !== "success")
      throw new Error("Chapa could not initiate the direct charge");
    const details = data.data;
    const providerRef = z.string().min(1).parse(details?.meta?.ref_id);
    refs.providerRef = providerRef;
    const instructions =
      typeof details.meta.message === "string"
        ? details.meta.message
        : undefined;
    switch (details.auth_type) {
      case "ussd":
        return pending(refs, instructions);
      case "otp": {
        const requestId = z.string().min(1).optional().parse(details.requestID);
        return {
          success: false,
          status: "otp_required",
          message: instructions || "Enter the OTP sent by your provider",
          data: {
            status: "otp_required",
            txRef,
            providerRef,
            paymentType,
            requestId,
          },
        };
      }
      default:
        throw new Error("Chapa returned an unsupported authorization step");
    }
  }

  async authorizePayment(
    input: OtpChallenge & { otp: string }
  ): Promise<EasyPayResponse> {
    const refs: PaymentRefs = {};
    return this.run(refs, async () => {
      const { txRef, providerRef, paymentType, requestId, otp } =
        otpAuthorization.parse(input);
      Object.assign(refs, { txRef, providerRef });
      this.checkMethod(paymentType);
      const config = this.authorization();
      if (!this.#encryptionKey)
        throw new Error("OTP authorization requires a Chapa encryption key");
      // Chapa's validate endpoint requires base64-encoded 3DES-ECB with PKCS padding.
      const cipher = createCipheriv(
        "des-ede3",
        Buffer.from(this.#encryptionKey),
        null
      );
      const plaintext = JSON.stringify({ requestID: requestId, otp });
      const encrypted = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final(),
      ]);
      const form = new FormData();
      form.set("reference", providerRef);
      form.set("client", encrypted.toString("base64"));
      const { data } = await axios.post(
        `${apiUrl}/validate?type=${paymentType}`,
        form,
        config
      );
      if (
        data?.status === "failed" ||
        (!data?.trx_ref && data?.status !== "success")
      ) {
        throw new Error("Chapa could not authorize the payment");
      }
      return awaitingVerification(refs);
    });
  }

  async verifyTransaction(
    txRef: string,
    expected: ExpectedPayment
  ): Promise<EasyPayResponse> {
    const refs: PaymentRefs = {};
    return this.run(refs, async () => {
      refs.txRef = transactionRef.parse(txRef);
      const order = expectedPayment.parse(expected);
      const url = `${apiUrl}/transaction/verify/${encodeURIComponent(
        refs.txRef
      )}`;
      const response = await axios.get(url, {
        ...this.authorization(),
        validateStatus: (status) =>
          status === 404 || (status >= 200 && status < 300),
      });
      const body = response.data;
      if (response.status === 404) {
        if (
          String(body?.message).trim().toLowerCase() === "payment not paid yet"
        )
          return pending(refs);
        throw new Error("Chapa could not find this transaction");
      }
      const payment = body?.data;
      if (payment?.tx_ref !== undefined && payment.tx_ref !== refs.txRef) {
        throw new Error(
          "Verified transaction reference does not match the order"
        );
      }
      if (
        payment?.status === "pending" ||
        (body?.status === "pending" && !payment)
      )
        return pending(refs);
      if (
        payment?.tx_ref === refs.txRef &&
        ["failed", "cancelled"].includes(payment.status)
      ) {
        return failed("Payment failed", refs);
      }
      if (body?.status !== "success" || payment?.status !== "success")
        throw new Error("Chapa did not confirm payment");
      const details = verifiedDetails.parse(payment);
      if (
        minorUnits(details.amount) !== minorUnits(order.amount) ||
        details.currency !== order.currency ||
        details.mode !== order.mode
      ) {
        throw new Error(
          "Verified amount, currency or mode does not match the order"
        );
      }
      const verified: VerifiedPayment = {
        status: "verified",
        txRef: details.tx_ref,
        providerRef: details.reference,
        amount: details.amount,
        currency: details.currency,
        mode: details.mode,
        createdAt: details.created_at,
      };
      return {
        success: true,
        status: "verified",
        message: "Order payment verified",
        data: verified,
      };
    });
  }
}
