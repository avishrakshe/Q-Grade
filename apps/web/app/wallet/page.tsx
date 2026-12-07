import { Attribution, Card } from "@/components/ui";
import { WalletCheck } from "./WalletCheck";

export default function WalletPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="display rise text-[clamp(3.5rem,7vw,6.5rem)]">Wallet check</h1>
        <p className="mt-5 text-base text-muted">
          How much of a wallet&apos;s value depends on authority keys that have no post-quantum backup. Mainnet, read-only.
        </p>
      </div>
      <Card>
        <WalletCheck />
      </Card>
      <Attribution />
    </div>
  );
}
