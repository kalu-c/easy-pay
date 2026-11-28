export const guides = [
  {
    slug: "",
    title: "Introduction",
    group: "Getting started",
    terms: "overview payments checkout",
  },
  {
    slug: "installation",
    title: "Installation",
    group: "Getting started",
    terms: "npm setup install migration keys",
  },
  {
    slug: "direct-payments",
    title: "Direct payments",
    group: "Payment guides",
    terms: "telebirr mpesa amole ussd otp banks wallets",
  },
  {
    slug: "hosted-checkout",
    title: "Hosted checkout",
    group: "Payment guides",
    terms: "redirect chapa checkout url",
  },
  {
    slug: "inline-checkout",
    title: "Inline checkout",
    group: "Payment guides",
    terms: "browser mobile public key polling",
  },
  {
    slug: "verification",
    title: "Order verification",
    group: "Reference",
    terms: "webhooks status settlement pending fulfill sql",
  },
  {
    slug: "api-reference",
    title: "API reference",
    group: "Reference",
    terms: "configuration statuses methods callbacks types",
  },
];
export const guideHref = (slug: string) => (slug ? `/docs/${slug}/` : "/docs/");
export const repository = "https://github.com/KALU-c/easy-pay";
