import { PaymentClient } from "./core/easy-pay";
import type { PublicPaymentProps } from "./types/index";

/** Public-key inline payments for browser and mobile clients. */
export class easyPay extends PaymentClient {
  constructor(options: PublicPaymentProps) {
    if ("secretKey" in options || "encryptionKey" in options) {
      throw new Error(
        "Configure Chapa secrets on your backend using @realkal/easy-pay/server"
      );
    }
    if (!options.publicKey)
      throw new Error("A public key is required for inline checkout");
    super(options);
  }
}

export type {
  PublicPaymentProps as EasyPaymentProps,
  CreatePaymentProps,
  EasyPayResponse,
  PaymentMethod,
} from "./types/index";
