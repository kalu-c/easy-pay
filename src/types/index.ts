import z from "zod";

export const inlineMethods = ["telebirr", "cbebirr", "ebirr", "mpesa"] as const;
export const directMethods = [
  ...inlineMethods,
  "awashbirr",
  "yaya",
  "boa_ussd",
  "amole",
] as const;
export const paymentMethods = [...directMethods, "chapa"] as const;
export type DirectMethod = (typeof directMethods)[number];
export type PaymentMethod = (typeof paymentMethods)[number];

export const transactionRef = z.string().trim().min(3);
const phone = z
  .string()
  .transform((value) => value.replace(/\s/g, ""))
  .pipe(
    z
      .string()
      .regex(
        /^(?:\+?251|0)?[79]\d{8}$/,
        "Enter a valid Ethiopian mobile number"
      )
  )
  .transform((value) => "0" + value.slice(-9));

const decimalString = z
  .string()
  .regex(
    /^\d+(?:\.\d{1,2})?$/,
    "Enter an amount with at most two decimal places"
  );
const decimalAmount = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(decimalString);

// Comparing decimal strings keeps exact ETB cents even for provider string amounts.
export function minorUnits(amount: string): bigint {
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export const expectedPayment = z.object({
  amount: decimalAmount.pipe(
    z
      .string()
      .refine((value) => minorUnits(value) > 0n, "Amount must be positive")
  ),
  currency: z.enum(["ETB", "USD"]),
  mode: z.enum(["test", "live"]),
});
export type ExpectedPayment = z.input<typeof expectedPayment>;

export const createPaymentSchema = z
  .object({
    mobile: phone.optional(),
    paymentType: z.enum(paymentMethods),
    amount: z.number().min(1).transform(String).pipe(decimalString),
    txRef: transactionRef.optional(),
    email: z.email().optional(),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    customization: z
      .object({
        logo: z.url().optional(),
        title: z.string().optional(),
        description: z.string().optional(),
      })
      .optional(),
    meta: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine(({ paymentType, mobile, amount }, ctx) => {
    if (
      (paymentType !== "chapa" && !mobile) ||
      (paymentType === "telebirr" && !mobile?.startsWith("09")) ||
      (paymentType === "mpesa" && !mobile?.startsWith("07"))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["mobile"],
        message: "Enter a valid phone number for this payment method",
      });
    }
    if (paymentType === "mpesa" && Number(amount) < 20) {
      ctx.addIssue({
        code: "custom",
        path: ["amount"],
        message: "M-Pesa requires at least 20 ETB",
      });
    }
  });
export type CreatePaymentProps = z.input<typeof createPaymentSchema>;
export type Payment = z.output<typeof createPaymentSchema> & { txRef: string };

export const verifiedDetails = z.object({
  tx_ref: z.string().min(1),
  reference: z.string().min(1),
  amount: decimalAmount,
  currency: z.enum(["ETB", "USD"]),
  mode: z.enum(["test", "live"]),
  status: z.literal("success"),
  created_at: z.string().min(1),
});
export type VerifiedPayment = {
  status: "verified";
  txRef: string;
  providerRef: string;
  amount: string;
  currency: "ETB" | "USD";
  mode: "test" | "live";
  createdAt: string;
};

export type PaymentRefs = { txRef?: string; providerRef?: string };
export type OtpChallenge = {
  txRef: string;
  providerRef: string;
  paymentType: DirectMethod;
  requestId?: string;
};

type Outcome<S extends string, D> = {
  success: S extends "verified" ? true : false;
  status: S;
  message: string;
  data: D;
};
export type EasyPayResponse =
  | Outcome<"verified", VerifiedPayment>
  | Outcome<
      "checkout_created",
      { status: "checkout_created"; txRef: string; checkoutUrl: string }
    >
  | Outcome<"otp_required", OtpChallenge & { status: "otp_required" }>
  | Outcome<"pending", PaymentRefs & { status: "pending" }>
  | Outcome<
      "awaiting_verification",
      PaymentRefs & { status: "awaiting_verification" }
    >
  | Outcome<"unknown", PaymentRefs & { status: "unknown" }>
  | Outcome<"failed" | "error", PaymentRefs | null>;

const clientOptions = z.object({
  publicKey: z
    .string()
    .regex(/^CHAPUBK.+$/)
    .optional(),
  paymentOptions: z.array(z.enum(paymentMethods)).optional(),
  generateRefId: z.function({ input: [], output: z.string() }).optional(),
  callbackUrl: z.url().optional(),
  returnUrl: z.url().optional(),
  maxRetry: z.number().int().min(1).optional(),
  retryDelay: z.number().nonnegative().optional(),
});
export const secretKeySchema = z.string().regex(/^CHASECK.+$/);
type Callbacks = {
  onSuccess?: (details: VerifiedPayment) => void;
  onFailure?: (message: string) => void;
};
export type PublicPaymentProps = z.input<typeof clientOptions> &
  Callbacks & { publicKey: string };
export type EasyPaymentProps = z.input<typeof clientOptions> &
  Callbacks & { secretKey?: string; encryptionKey?: string };
export { clientOptions };

export const otpAuthorization = z.object({
  txRef: transactionRef,
  providerRef: z.string().min(1),
  paymentType: z.enum(directMethods),
  requestId: z.string().min(1).optional(),
  otp: z.string().regex(/^\d+$/, "Enter the OTP as digits"),
});
