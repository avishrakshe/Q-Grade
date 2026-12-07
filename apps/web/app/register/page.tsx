import { Card } from "@/components/ui";
import { PROTOTYPE_LABEL } from "@/lib/cluster";
import { RegisterFlow } from "./RegisterFlow";

export default function RegisterPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <p className="inline-block rounded border border-watch/60 px-2 py-0.5 text-xs text-watch">{PROTOTYPE_LABEL}</p>
        <h1 className="display rise mt-4 text-[clamp(3rem,6vw,5.5rem)]">Register a post-quantum backup key</h1>
        <p className="mt-5 text-base text-muted">
          Generate post-quantum keys in this browser, download them encrypted, and record a 32-byte commitment to the public keys onchain.
          Private keys never leave this page and are never sent to any server.
        </p>
      </div>
      <Card>
        <RegisterFlow />
      </Card>
      <Card>
        <h2 className="display text-3xl">What gets stored onchain</h2>
        <p className="mt-2 text-sm text-muted">
          One account per wallet at PDA [&quot;backup&quot;, owner]: the commitment sha256(scheme_id ‖ public_key, …) sorted by scheme id, a
          scheme bitmask, and timestamps. The wallet pays a refundable rent deposit (about 0.0015 SOL) that comes back on close. A Q-Grade
          rating treats an authority key with a record here as PQ-protected.
        </p>
      </Card>
    </div>
  );
}
