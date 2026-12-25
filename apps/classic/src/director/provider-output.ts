import { z } from "zod";

const part = z.object({ type: z.string(), text: z.string().optional() });
export function readProviderText(raw: unknown, anthropic: boolean) {
	const content = anthropic
		? z.object({ content: z.array(part) }).parse(raw).content
		: z
				.object({
					output: z.array(
						z.object({ type: z.string(), content: z.array(part).optional() }),
					),
				})
				.parse(raw)
				.output.filter((item) => item.type === "message")
				.flatMap((item) => item.content ?? []);
	return content
		.filter((item) => item.type === (anthropic ? "text" : "output_text"))
		.map((item) => item.text ?? "")
		.join("");
}
