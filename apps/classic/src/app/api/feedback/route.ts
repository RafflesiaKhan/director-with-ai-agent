import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { MAX_MESSAGE_LENGTH } from "@/feedback/types";

const submitSchema = z.object({
	message: z
		.string()
		.min(1, "Message is required")
		.max(MAX_MESSAGE_LENGTH, "Message too long"),
});

export async function POST(request: NextRequest) {
	if (
		!process.env.DATABASE_URL ||
		!process.env.UPSTASH_REDIS_REST_URL ||
		!process.env.UPSTASH_REDIS_REST_TOKEN
	)
		return NextResponse.json(
			{ error: "Feedback is unavailable in this deployment." },
			{ status: 503 },
		);
	const [{ checkRateLimit }, { submitFeedback }] = await Promise.all([
		import("@/auth/rate-limit"),
		import("@/feedback"),
	]);
	const { limited } = await checkRateLimit({ request });
	if (limited) {
		return NextResponse.json({ error: "Too many requests" }, { status: 429 });
	}

	const body = await request.json();
	const result = submitSchema.safeParse(body);

	if (!result.success) {
		return NextResponse.json(
			{ error: "Invalid input", details: result.error.flatten().fieldErrors },
			{ status: 400 },
		);
	}

	const entry = await submitFeedback(result.data);
	return NextResponse.json({ entry }, { status: 201 });
}
