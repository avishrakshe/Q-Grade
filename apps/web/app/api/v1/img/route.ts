// Token logo proxy for Q-Shield: some networks (and phones) can't reach CoinGecko's image CDN directly.
// Only CoinGecko image hosts are allowed, so this can't be used as an open proxy.

const ALLOWED = new Set(["coin-images.coingecko.com", "assets.coingecko.com"]);
const MAX_BYTES = 512 * 1024;

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("u");
  let src: URL;
  try {
    src = new URL(raw ?? "");
  } catch {
    return new Response("bad url", { status: 400 });
  }
  if (src.protocol !== "https:" || !ALLOWED.has(src.hostname)) return new Response("host not allowed", { status: 400 });

  const res = await fetch(src, { headers: { "user-agent": "Q-Grade/1.0 (+https://q-grade.vercel.app)" } }).catch(() => null);
  if (!res?.ok) return new Response("upstream error", { status: 502 });
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) return new Response("not an image", { status: 502 });
  const body = await res.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return new Response("too large", { status: 502 });

  return new Response(body, {
    headers: {
      "content-type": type,
      "cache-control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
    },
  });
}
