import { ACTIONS_CORS } from "@/lib/actions";

// Maps website pages to Action endpoints so Blink clients can unfurl /asset/<mint> links.
export function GET() {
  return Response.json(
    {
      rules: [
        { pathPattern: "/asset/*", apiPath: "/api/actions/grade/*" },
        { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
      ],
    },
    { headers: ACTIONS_CORS },
  );
}

export const OPTIONS = GET;
