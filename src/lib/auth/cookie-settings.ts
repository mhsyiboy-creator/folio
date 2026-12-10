const configuredBaseURL = process.env.BETTER_AUTH_URL?.trim();

export const secureAuthCookies = configuredBaseURL
  ? new URL(configuredBaseURL).protocol === "https:"
  : process.env.NODE_ENV === "production";

export const authCookiePrefix = secureAuthCookies ? "__Host-" : "";
