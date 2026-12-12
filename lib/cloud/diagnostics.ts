export type CloudCheckState = "ready" | "missing" | "blocked" | "error";

/**
 * Classifies the HTTP response from an optional server-function probe.
 * A 400 response means the endpoint exists and rejected the probe payload,
 * which is sufficient to confirm that the function is deployed.
 */
export function classifyFunctionProbeStatus(status: number | undefined): CloudCheckState {
  if (status === 400) return "ready";
  if (status === 404 || status === 503) return "missing";
  if (status === 401 || status === 403) return "blocked";
  return "error";
}

export function describeCloudCheck(state: CloudCheckState): string {
  switch (state) {
    case "ready": return "The cloud function is deployed and reachable.";
    case "missing": return "The cloud function is not deployed or is temporarily unavailable.";
    case "blocked": return "The cloud function is reachable, but access is blocked.";
    default: return "The cloud function status could not be verified.";
  }
}
