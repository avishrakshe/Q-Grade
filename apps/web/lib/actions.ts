// Solana Actions (Blinks) helpers — spec: https://solana.com/developers/docs/tools/actions
// Ratings read mainnet, so the actions advertise mainnet (the linked actions are external links: nothing is signed).
export const ACTION_VERSION = "2.4";
export const BLOCKCHAIN_IDS = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

export const ACTIONS_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": ACTION_VERSION,
  "X-Blockchain-Ids": BLOCKCHAIN_IDS,
  "Content-Type": "application/json",
};

export const actionJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: ACTIONS_CORS });
export const actionError = (message: string, status = 400) => actionJson({ message }, status);
export const options = () => new Response(null, { headers: ACTIONS_CORS });

export interface LinkedAction {
  type: "transaction" | "message" | "post" | "external-link";
  href: string;
  label: string;
  parameters?: { name: string; label: string; required?: boolean; pattern?: string; patternDescription?: string }[];
}
export interface ActionGetResponse {
  type?: "action";
  icon: string;
  title: string;
  description: string;
  label: string;
  disabled?: boolean;
  links?: { actions: LinkedAction[] };
  error?: { message: string };
}
