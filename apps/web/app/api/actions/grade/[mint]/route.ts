import { POWER_LABEL, compactUsd, ktcLabel } from "@/lib/format";
import { actionError, actionJson, options, type ActionGetResponse } from "@/lib/actions";
import { PROTOTYPE_LABEL } from "@/lib/cluster";
import { BASE58, appUrl, ratingSummary } from "@/lib/rating";

export const OPTIONS = options;

/** Blink: the Q-Grade card for one asset. */
export async function GET(req: Request, ctx: RouteContext<"/api/actions/grade/[mint]">) {
  const { mint } = await ctx.params;
  const base = appUrl(req);
  const r = await ratingSummary(mint);
  if ("error" in r) return actionError(r.error);
  const who = r.symbol ? `${r.symbol}${r.name ? ` (${r.name})` : ""}` : mint;
  const lines = [
    `Grade ${r.grade} · keys to compromise ${ktcLabel(r.ktc)}${r.worstPower ? ` · worst path: ${POWER_LABEL[r.worstPower]}` : ""}.`,
    r.valueAtRiskUsd !== null && r.valueAtRiskUsd > 0
      ? `${compactUsd(r.valueAtRiskUsd)} of ${compactUsd(r.marketCapUsd)} depends on keys with no post-quantum backup (QAMC stress test, not a price).`
      : r.grade === "NR"
        ? "Not rated: part of the chain of control could not be resolved."
        : "",
    "Data provided by CoinGecko.",
  ].filter(Boolean);
  const body: ActionGetResponse = {
    type: "action",
    icon: `${base}/api/og/${mint}?shape=square`,
    title: `Q-Grade: ${who}`,
    description: lines.join(" "),
    label: "Open rating",
    links: {
      actions: [
        { type: "external-link", label: "Full chain of control", href: `${base}/api/actions/grade/${mint}?go=asset` },
        { type: "external-link", label: `Register a PQ backup (${PROTOTYPE_LABEL.split(" —")[0]})`, href: `${base}/api/actions/grade/${mint}?go=register` },
      ],
    },
  };
  return actionJson(body);
}

/** Linked actions here are external links: nothing to sign (PQ keys must be generated in the browser, not by a server). */
export async function POST(req: Request, ctx: RouteContext<"/api/actions/grade/[mint]">) {
  const { mint } = await ctx.params;
  if (!BASE58.test(mint)) return actionError("not a Solana address");
  const go = new URL(req.url).searchParams.get("go");
  const base = appUrl(req);
  const externalLink = go === "register" ? `${base}/register` : `${base}/asset/${mint}`;
  return actionJson({ type: "external-link", externalLink, message: go === "register" ? "Opens the key generator" : "Opens the full rating" });
}
