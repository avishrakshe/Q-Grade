import { Suspense } from "react";
import { Card } from "@/components/ui";
import { getLiveEvidence } from "@/lib/clients";
import { getEvidence } from "@/lib/data";
import { explorer } from "@/lib/format";

export default function EvidencePage({ params }: PageProps<"/evidence/[id]">) {
  return (
    <Suspense fallback={<Card>Loading evidence…</Card>}>
      {params.then(({ id }) => (
        <EvidenceView id={id} />
      ))}
    </Suspense>
  );
}

function EvidenceView({ id }: { id: string }) {
  const e = getEvidence(id) ?? getLiveEvidence(id);
  if (!e)
    return (
      <Card>
        <h1 className="font-semibold">Evidence {id}</h1>
        <p className="mt-2 text-sm text-muted">Not found in the current snapshot. Evidence from live lookups is kept in memory only for a while.</p>
      </Card>
    );
  const params = e.params as unknown[] | Record<string, unknown>;
  const firstParam = Array.isArray(params) && typeof params[0] === "string" ? params[0] : null;
  const isTx = e.method === "getTransaction";
  return (
    <Card>
      <p className="text-xs text-muted">Evidence record</p>
      <h1 className="font-mono text-lg">{e.id}</h1>
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted">Source</dt>
        <dd>{e.source === "coingecko" ? "CoinGecko API (Pro)" : e.source === "solana-rpc" ? "Solana mainnet RPC" : e.source}</dd>
        {e.path && (
          <>
            <dt className="text-muted">Endpoint</dt>
            <dd className="font-mono break-all">GET {e.path}</dd>
          </>
        )}
        {e.method && (
          <>
            <dt className="text-muted">Method</dt>
            <dd className="font-mono">{e.method}</dd>
          </>
        )}
        <dt className="text-muted">Params</dt>
        <dd>
          <pre className="overflow-x-auto rounded bg-panel2 p-2 text-xs">{JSON.stringify(e.params, null, 2)}</pre>
        </dd>
        <dt className="text-muted">Fetched</dt>
        <dd>{e.fetchedAt}</dd>
        {e.slot !== undefined && (
          <>
            <dt className="text-muted">Slot</dt>
            <dd className="font-mono">{e.slot}</dd>
          </>
        )}
        <dt className="text-muted">Response sha256</dt>
        <dd className="font-mono break-all text-xs">{e.sha256}</dd>
        {firstParam && (
          <>
            <dt className="text-muted">Verify</dt>
            <dd>
              <a className="text-accent underline" href={isTx ? explorer.tx(firstParam) : explorer.address(firstParam)} target="_blank" rel="noreferrer">
                Open in Solana Explorer
              </a>
            </dd>
          </>
        )}
        {e.source === "coingecko" && (
          <>
            <dt className="text-muted">Attribution</dt>
            <dd>
              Data provided by{" "}
              <a className="underline" href="https://www.coingecko.com" target="_blank" rel="noreferrer">
                CoinGecko
              </a>
            </dd>
          </>
        )}
      </dl>
    </Card>
  );
}
