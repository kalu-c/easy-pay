import axios from "axios";
import { nanoid } from "nanoid";
import z from "zod";
import {
  clientOptions,
  createPaymentSchema,
  inlineMethods,
  transactionRef,
  type CreatePaymentProps,
  type EasyPaymentProps,
  type EasyPayResponse,
  type Payment,
  type PaymentMethod,
  type PaymentRefs,
} from "../types/index";

const inlineUrl = "https://inline.chapaservices.net/v1/inline";
export const apiUrl = "https://api.chapa.co/v1";

export function requestConfig(key: string) {
  return { headers: { Authorization: `Bearer ${key}` }, timeout: 30_000 };
}

export function chargeForm(payment: Payment) {
  const form = new FormData();
  form.append("amount", payment.amount);
  form.append("currency", "ETB");
  form.append("tx_ref", payment.txRef);
  form.append("mobile", payment.mobile!);
  for (const field of ["email", "first_name", "last_name"] as const) {
    if (payment[field] !== undefined) form.append(field, payment[field]);
  }
  for (const field of ["customization", "meta"] as const) {
    if (payment[field] !== undefined)
      form.append(field, JSON.stringify(payment[field]));
  }
  return form;
}

export function pending(
  refs: PaymentRefs,
  message = "Payment is pending"
): EasyPayResponse {
  return {
    success: false,
    status: "pending",
    message,
    data: { ...refs, status: "pending" },
  };
}

export function awaitingVerification(refs: PaymentRefs): EasyPayResponse {
  return {
    success: false,
    status: "awaiting_verification",
    message: "Verify the order on the server",
    data: { ...refs, status: "awaiting_verification" },
  };
}

export function failed(message: string, refs: PaymentRefs): EasyPayResponse {
  return { success: false, status: "failed", message, data: refs };
}

export abstract class PaymentClient {
  protected readonly options: Omit<
    EasyPaymentProps,
    "secretKey" | "encryptionKey"
  >;
  private activeRequests = 0;
  public error: string | undefined;

  protected constructor(
    options: Omit<EasyPaymentProps, "secretKey" | "encryptionKey">
  ) {
    this.options = {
      ...clientOptions.parse(options),
      onSuccess: options.onSuccess,
      onFailure: options.onFailure,
    };
  }

  get isLoading() {
    return this.activeRequests > 0;
  }

  generateRefId(size = 10) {
    return nanoid(size);
  }

  protected checkMethod(method: PaymentMethod) {
    if (
      this.options.paymentOptions &&
      !this.options.paymentOptions.includes(method)
    ) {
      throw new Error("Payment method is disabled");
    }
  }

  // Call application callbacks after classifying the outcome. A callback exception
  // must never turn a verified payment into a provider failure.
  protected async run(
    refs: PaymentRefs,
    operation: () => Promise<EasyPayResponse>
  ): Promise<EasyPayResponse> {
    this.activeRequests++;
    try {
      let result: EasyPayResponse;
      try {
        result = await operation();
      } catch (error) {
        if (
          axios.isAxiosError(error) &&
          (!error.response ||
            error.response.status >= 500 ||
            error.response.status === 408 ||
            error.response.status === 429)
        ) {
          result = {
            success: false,
            status: "unknown",
            message:
              "Payment status is unknown. Check the existing transaction reference.",
            data: { ...refs, status: "unknown" },
          };
        } else {
          const message =
            error instanceof z.ZodError
              ? z.prettifyError(error)
              : error instanceof Error
              ? error.message
              : "Payment request failed";
          result = {
            success: false,
            status: "error",
            message,
            data: Object.keys(refs).length ? refs : null,
          };
        }
      }
      this.error =
        result.status === "failed" || result.status === "error"
          ? result.message
          : undefined;
      if (result.status === "verified")
        await this.options.onSuccess?.(result.data);
      if (result.status === "failed" || result.status === "error")
        await this.options.onFailure?.(result.message);
      return result;
    } finally {
      this.activeRequests--;
    }
  }

  async createPayment(input: CreatePaymentProps): Promise<EasyPayResponse> {
    const refs: PaymentRefs = {};
    return this.run(refs, async () => {
      const payment = createPaymentSchema.parse(input);
      this.checkMethod(payment.paymentType);
      const txRef = transactionRef.parse(
        payment.txRef ?? this.options.generateRefId?.() ?? this.generateRefId()
      );
      refs.txRef = txRef;
      return this.initiate({ ...payment, txRef }, refs);
    });
  }

  protected async initiate(
    payment: Payment,
    refs: PaymentRefs
  ): Promise<EasyPayResponse> {
    const method = z.enum(inlineMethods).safeParse(payment.paymentType);
    const key = this.options.publicKey;
    if (!method.success || !key)
      throw new Error(
        "This payment method requires a server client with a secret key"
      );
    const form = chargeForm(payment);
    form.append("payment_method", method.data);
    const { data } = await axios.post(
      `${inlineUrl}/charge`,
      form,
      requestConfig(key)
    );
    if (data?.status !== "success")
      throw new Error("Chapa could not initiate the inline payment");
    refs.providerRef = z.string().min(1).parse(data.data?.meta?.ref_id);
    return this.pollInline(refs.providerRef, method.data, key, refs);
  }

  async verifyPayment(
    refId: string,
    paymentMethod: string,
    txRef?: string
  ): Promise<EasyPayResponse> {
    const refs: PaymentRefs = { providerRef: refId };
    return this.run(refs, async () => {
      const method = z.enum(inlineMethods).parse(paymentMethod);
      this.checkMethod(method);
      z.string().min(1).parse(refId);
      if (txRef !== undefined) refs.txRef = transactionRef.parse(txRef);
      if (!this.options.publicKey)
        throw new Error("Inline polling requires a public key");
      return this.pollInline(refId, method, this.options.publicKey, refs);
    });
  }

  private async pollInline(
    refId: string,
    method: string,
    key: string,
    refs: PaymentRefs
  ): Promise<EasyPayResponse> {
    const attempts = this.options.maxRetry ?? 3;
    const form = new FormData();
    form.append("reference", refId);
    form.append("payment_method", method);
    for (let attempt = 0; attempt < attempts; attempt++) {
      const { data } = await axios.post(
        `${inlineUrl}/validate`,
        form,
        requestConfig(key)
      );
      const status = data?.data?.status;
      if (status === "success" && data.status === "success") {
        return awaitingVerification(refs);
      }
      if (status === "failed" || status === "cancelled")
        return failed("Inline payment failed", refs);
      if (status !== "pending")
        throw new Error("Unexpected inline verification response");
      if (attempt + 1 < attempts) {
        await new Promise((resolve) =>
          setTimeout(resolve, (this.options.retryDelay ?? 3) * 1000)
        );
      }
    }
    return pending(refs);
  }
}
