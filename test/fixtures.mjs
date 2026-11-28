import axios, { AxiosError } from "axios";

export const publicKey = "CHAPUBK_TEST-fixture";
export const secretKey = "CHASECK_TEST-fixture";
export const encryptionKey = "123456789012345678901234";
export const order = { amount: "120.50", currency: "ETB", mode: "test" };
export const txRef = "order-123";
export const providerRef = "provider-456";
export const mobile = "+251 912 345 678";

export function charge(authType = "ussd") {
  return {
    status: "success",
    data: {
      auth_type: authType,
      requestID: "challenge-789",
      meta: { ref_id: providerRef, payment_status: "PENDING" },
    },
  };
}

export function settlement(overrides = {}) {
  return {
    status: "success",
    data: {
      status: "success",
      tx_ref: txRef,
      reference: providerRef,
      amount: 120.5,
      currency: "ETB",
      mode: "test",
      created_at: "2025-01-02T10:00:00Z",
      ...overrides,
    },
  };
}

// Replace only Axios's transport. URL selection, serialization, auth headers,
// response handling and the published package entry points are exercised normally.
export function transport(t, ...replies) {
  const requests = [];
  const original = axios.defaults.adapter;
  axios.defaults.adapter = async (config) => {
    requests.push(config);
    const reply = replies.shift();
    if (!reply) throw new Error("Unexpected HTTP request");
    if (reply instanceof Error) throw reply;
    const { body, status = 200 } =
      typeof reply === "function" ? await reply(config) : reply;
    const response = {
      data: body,
      status,
      statusText: "",
      headers: {},
      config,
    };
    if (!config.validateStatus(status)) {
      throw new AxiosError(
        `Request failed with status code ${status}`,
        undefined,
        config,
        undefined,
        response
      );
    }
    return response;
  };
  t.after(() => {
    axios.defaults.adapter = original;
  });
  return requests;
}
