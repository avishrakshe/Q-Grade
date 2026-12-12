import { NextResponse, type NextRequest } from "next/server";

// Pages stream behind Suspense, so a notFound() inside them cannot change the status code anymore.
// Reject malformed addresses and evidence ids here so they get a real 404.
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVIDENCE = /^(cg|rpc|drv)_[0-9a-f]{16}$/;

export function proxy(request: NextRequest) {
  const [, section, id] = request.nextUrl.pathname.split("/");
  const ok = section === "evidence" ? EVIDENCE.test(id ?? "") : BASE58.test(decodeURIComponent(id ?? ""));
  if (ok) return NextResponse.next();
  return NextResponse.rewrite(new URL("/_q_not_found", request.url));
}

export const config = {
  matcher: ["/asset/:id", "/evidence/:id", "/badge/:id", "/embed/:id"],
};
