import { actionError, actionJson, options, type ActionGetResponse } from "@/lib/actions";
import { BASE58, appUrl } from "@/lib/rating";

export const OPTIONS = options;

/** Blink with an input: paste any Solana token mint or program id. */
export async function GET(req: Request) {
  const base = appUrl(req);
  const body: ActionGetResponse = {
    type: "action",
    icon: `${base}/icon.svg`,
    title: "Q-Grade: post-quantum readiness of Solana assets",
    description:
      "Who can mint, freeze, move or rewrite a Solana asset, how many keys an attacker would need, and whether those keys have a post-quantum backup. Data provided by CoinGecko.",
    label: "Grade",
    links: {
      actions: [
        {
          type: "external-link",
          label: "Grade",
          href: `${base}/api/actions/grade?mint={mint}`,
          parameters: [{ name: "mint", label: "Token mint or program address", required: true, pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$", patternDescription: "base58 address" }],
        },
      ],
    },
  };
  return actionJson(body);
}

export async function POST(req: Request) {
  const mint = new URL(req.url).searchParams.get("mint") ?? "";
  if (!BASE58.test(mint)) return actionError("not a Solana address");
  return actionJson({ type: "external-link", externalLink: `${appUrl(req)}/asset/${mint}` });
}
