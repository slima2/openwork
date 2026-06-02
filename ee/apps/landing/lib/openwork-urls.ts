function trimUrl(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim().replace(/\/+$/, "");
  return trimmed || fallback;
}

export const OPENWORK_LANDING_URL = trimUrl(
  process.env.NEXT_PUBLIC_OPENWORK_LANDING_URL,
  "https://openworklabs.com",
);

export const OPENWORK_CLOUD_URL = trimUrl(
  process.env.NEXT_PUBLIC_OPENWORK_CLOUD_URL,
  "https://app.openworklabs.com",
);

export const OPENWORK_CLOUD_SIGNUP_URL = `${OPENWORK_CLOUD_URL}?mode=sign-up`;
export const OPENWORK_CLOUD_BILLING_URL = `${OPENWORK_CLOUD_URL}/dashboard/billing`;
export const OPENWORK_ENTERPRISE_URL = `${OPENWORK_LANDING_URL}/enterprise`;
export const OPENWORK_PRICING_URL = `${OPENWORK_LANDING_URL}/pricing`;
export const OPENWORK_DOCS_URL = `${OPENWORK_LANDING_URL}/docs`;
export const OPENWORK_TRUST_URL = `${OPENWORK_LANDING_URL}/trust`;
export const OPENWORK_FEEDBACK_URL = `${OPENWORK_LANDING_URL}/feedback`;
