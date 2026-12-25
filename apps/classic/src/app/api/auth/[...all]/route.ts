import { toNextJsHandler } from "better-auth/next-js";

async function handler(request: Request) {
	if (
		!process.env.DATABASE_URL ||
		!process.env.BETTER_AUTH_SECRET ||
		!process.env.UPSTASH_REDIS_REST_URL ||
		!process.env.UPSTASH_REDIS_REST_TOKEN
	)
		return Response.json(
			{ error: "Accounts are unavailable in this deployment." },
			{ status: 503 },
		);
	const { auth } = await import("@/auth/server");
	return toNextJsHandler(auth)[request.method === "POST" ? "POST" : "GET"](
		request,
	);
}

export { handler as GET, handler as POST };
