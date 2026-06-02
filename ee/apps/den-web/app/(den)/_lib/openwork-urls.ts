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
  process.env.OPENWORK_DEV_MODE === "1" ? "http://localhost:3005" : "https://app.openworklabs.com",
);

export const OPENWORK_FEEDBACK_URL = trimUrl(
  process.env.NEXT_PUBLIC_OPENWORK_FEEDBACK_URL,
  `${OPENWORK_LANDING_URL}/feedback`,
);

export const OPENWORK_DOCS_URL = trimUrl(
  process.env.NEXT_PUBLIC_OPENWORK_DOCS_URL,
  `${OPENWORK_LANDING_URL}/docs`,
);

export const DEFAULT_AUTH_CALLBACK_URL = trimUrl(
  process.env.NEXT_PUBLIC_OPENWORK_AUTH_CALLBACK_URL,
  OPENWORK_CLOUD_URL,
);
