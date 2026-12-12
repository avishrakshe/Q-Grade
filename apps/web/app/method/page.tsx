import { Attribution, Card, GradeBadge } from "@/components/ui";

const GRADES: [string, string][] = [
  ["AAA", "No powers, or every authority is revoked / the program is immutable"],
  ["AA", "Worst path is a multisig needing ≥ 3 keys, with a time lock, and at least M of its keys have a post-quantum backup"],
  ["A", "Worst path is a multisig needing ≥ 3 keys"],
  ["BBB", "Worst path is a multisig needing 2 keys"],
  ["BB", "A single key holds freeze only"],
  ["B", "A single key holds mint"],
  ["C", "A single key holds program upgrade or a permanent delegate"],
  ["D", "As C, and that authority changed in the last 30 days"],
  ["NR", "The worst power could not be resolved. Never guessed"],
];

export default function Method() {
  return (
    <article className="max-w-3xl space-y-6 text-sm leading-relaxed">
      <h1 className="display rise text-[clamp(3.5rem,7vw,6.5rem)]">Rating method</h1>
      <p className="text-muted">
        Q-Grade asks three questions about each Solana asset: who can move, mint, freeze or rewrite it; how many keys an attacker would
        need (keys to compromise, KtC); and whether those keys have a registered post-quantum backup.
      </p>

      <Card>
        <h2 className="display text-3xl">Powers and weights</h2>
        <table className="mt-2 w-full">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1">Power</th>
              <th>Source</th>
              <th>Weight w</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["Permanent delegate", "Token-2022 extension: can transfer or burn from every holder", "1.0"],
              ["Program upgrade", "Upgrade authority of the program that controls the asset (DEX program, or the program behind a PDA authority)", "1.0"],
              ["Mint", "Mint authority", "0.6"],
              ["Freeze", "Freeze authority", "0.4"],
            ].map(([a, b, c]) => (
              <tr key={a} className="border-t border-line">
                <td className="py-1.5 pr-3">{a}</td>
                <td className="pr-3 text-muted">{b}</td>
                <td className="font-mono">{c}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card>
        <h2 className="display text-3xl">Keys to compromise</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>Single key (on-curve address): 1</li>
          <li>SPL Token native multisig or Squads (v3/v4) multisig, m-of-n: the sum of the m cheapest members (each member resolved in turn)</li>
          <li>PDA: the KtC of the upgrade authority of the program that signs for it (signer inferred from the account owner or from recent transactions, and labelled inferred)</li>
          <li>Revoked authority or immutable program: ∞</li>
          <li>Anything not resolved: unknown → NR</li>
        </ul>
      </Card>

      <Card>
        <h2 className="display text-3xl">Grades: the worst power wins</h2>
        <table className="mt-2 w-full">
          <tbody>
            {GRADES.map(([g, d]) => (
              <tr key={g} className="border-t border-line">
                <td className="w-16 py-1.5">
                  <GradeBadge grade={g as never} size="sm" />
                </td>
                <td className="text-muted">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card>
        <h2 className="display text-3xl">Quantum-Adjusted Market Cap (stress test, not a price)</h2>
        <p className="mt-2 font-mono">QAMC = exposed value × Π (1 − w × u)</p>
        <p className="mt-1 text-muted">u = 1 when the power is unprotected, else 0. Value at quantum risk = exposed value − QAMC.</p>
        <p className="mt-2 text-muted">
          Exposed value is CoinGecko&apos;s market cap, except when that figure counts other chains (USDC, USDT…): a Solana mint authority
          only controls Solana supply, so we use Solana supply × price. Without a market cap, FDV is used and labelled.
        </p>
      </Card>

      <Card>
        <h2 className="display text-3xl">Quantum Exposure Report: the factors</h2>
        <p className="mt-2 text-muted">
          Every token page and <code className="font-mono">/api/v1/report/&lt;mint&gt;</code> explain the grade with seven factors. Each one
          carries its raw value, the CoinGecko or RPC response it came from, and a level: low exposure, watch, high exposure, or NR when the
          data is missing (never filled in as zero).
        </p>
        <table className="mt-3 w-full">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3">Factor</th>
              <th className="pr-3">Value</th>
              <th>Levels</th>
            </tr>
          </thead>
          <tbody className="align-top">
            {[
              ["Authority", "Keys to compromise on the worst power (RPC)", "from the grade: AAA–A low · BBB–BB watch · B–D high"],
              ["Value at risk", "exposed value − QAMC (RPC + CoinGecko market cap)", "0% low · < 40% watch · ≥ 40% high"],
              ["Holder keys", "share of supply among the top 40 holders that sits at on-curve addresses (CoinGecko top holders; on-curve test with Ed25519)", "< 20% low · 20–50% watch · ≥ 50% high"],
              ["Concentration", "share held by the top 10 (CoinGecko token info)", "< 40% low · 40–70% watch · ≥ 70% high"],
              ["Migration path", "can each live authority swap its keys? revoked, multisig, smart account or program vs a bare keypair", "nothing live or all smart accounts: low · multisig or program: watch · any bare keypair: high"],
              ["PQ backup", "live authorities with enough signers holding a registered backup key", "all low · some watch · none high"],
              ["Liquidity", "USD reserve and 24h volume of the token's pools (CoinGecko pools)", "context only"],
            ].map(([a, b, c]) => (
              <tr key={a} className="border-t border-line">
                <td className="py-1.5 pr-3">{a}</td>
                <td className="pr-3 text-muted">{b}</td>
                <td className="text-muted">{c}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-muted">
          Liquidity counts only pools whose two sides are the token itself, SOL, USDC or USDT, and whose reported reserve is at most 500× its
          24h volume. CoinGecko prices a pool&apos;s reserve from both tokens, so a pool paired with a mispriced token can report billions.
        </p>
        <p className="mt-2 text-muted">
          Holder keys: on Solana an address is its public key. An on-curve address has a private key behind it (one Ed25519 key); an
          off-curve address is a program-derived account with no private key at all. A keypair holder is not &quot;broken&quot;. It is
          simply the kind of key a future quantum computer would target first.
        </p>
      </Card>

      <Card>
        <h2 className="display text-3xl">Data sources</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>CoinGecko Pro API: universe (megafilter, categories, coins list), prices, market caps, token info and authority flags (cross-checked against RPC), treasuries, FX</li>
          <li>Solana mainnet RPC: mint accounts and Token-2022 extensions, BPF upgradeable loader programdata, SPL multisig and Squads accounts, transaction history</li>
          <li>Post-quantum backup registry: a devnet prototype (not the official Solana program)</li>
        </ul>
        <p className="mt-2 text-muted">Every number links to an evidence record: source, request, time, slot and a sha256 of the response.</p>
      </Card>

      <Card>
        <h2 className="display text-3xl">Known limits</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>Custodial and MPC keys look like a single key onchain; their internal controls are not visible.</li>
          <li>PDA signers are inferred and labelled as such.</li>
          <li>Busy mints have more history than we page through; if the 30-day window isn&apos;t fully covered, a change is reported as unknown, not &quot;none&quot;.</li>
          <li>The registry is a devnet prototype. Falcon keys come from a Round-3 implementation, which may change when FN-DSA (FIPS 206) is final.</li>
        </ul>
      </Card>
      <Attribution />
    </article>
  );
}
