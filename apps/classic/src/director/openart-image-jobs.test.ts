import { expect, mock, test } from "bun:test";
import {
	imageJobAction,
	newImageJobState,
	mcpData,
} from "./openart-image-jobs";
const reference = {
	id: "popy",
	type: "image",
	url: "https://cdn.openart.ai/popy.png",
	label: "Popy",
};
const input = {
	action: "image_quote",
	key: "project:scene:prompt",
	prompt: "Popy shares an apple. Preserve reference identity.",
	ratio: "16:9",
	references: [reference],
};
function fixture() {
	const state = newImageJobState();
	const call = mock(
		async (name: string, _args: Record<string, unknown>): Promise<unknown> =>
			name === "openart_model_form_get"
				? { jsonSchema: { properties: { prompt: {}, visualReferences: {} } } }
				: name === "openart_model_cost"
					? {
							items: [
								{
									model: "nano-banana-pro",
									mode: "image2image",
									quantity: 1,
									totalCredits: 40,
									affordable: true,
								},
							],
						}
					: name === "openart_generate_image"
						? { historyId: "job-1", status: "PENDING" }
						: {
								historyId: "job-1",
								status: "COMPLETED",
								resources: [
									{
										id: "image-1",
										mediaType: "image",
										url: "https://cdn.openart.ai/generated.png",
									},
								],
							},
	);
	return { state, call };
}
async function quote(f: ReturnType<typeof fixture>) {
	return (await imageJobAction(input, f.state, f.call)) as {
		quoteId: string;
		credits: number;
	};
}
test("quote is one reference-backed image and cannot submit or alter generation parameters", async () => {
	const f = fixture(),
		q = await quote(f);
	expect(q.credits).toBe(40);
	expect(f.call.mock.calls.map((call) => call[0])).toEqual([
		"openart_model_form_get",
		"openart_model_cost",
	]);
	expect(f.call.mock.calls[1][1]).toMatchObject({
		params: { imageCount: 1, resolution: "1K", visualReferences: [reference] },
	});
	await expect(
		imageJobAction(
			{ action: "image_start", quoteId: q.quoteId, prompt: "Different" },
			f.state,
			f.call,
		),
	).rejects.toThrow();
	expect(f.call).toHaveBeenCalledTimes(2);
});
test("concurrent/replayed starts share exactly one submitted job", async () => {
	const f = fixture(),
		q = await quote(f);
	const start = { action: "image_start", quoteId: q.quoteId };
	const results = await Promise.all([
		imageJobAction(start, f.state, f.call),
		imageJobAction(start, f.state, f.call),
	]);
	expect(results[0]).toEqual(results[1]);
	await imageJobAction(start, f.state, f.call);
	expect(
		f.call.mock.calls.filter((call) => call[0] === "openart_generate_image"),
	).toHaveLength(1);
});
test("uncertain submission cannot automatically retry", async () => {
	const f = fixture(),
		q = await quote(f);
	f.call.mockImplementation(async () => {
		throw new Error("Connection lost after provider accepted");
	});
	for (let i = 0; i < 2; i++)
		await expect(
			imageJobAction(
				{ action: "image_start", quoteId: q.quoteId },
				f.state,
				f.call,
			),
		).rejects.toThrow("Connection lost");
	expect(f.call).toHaveBeenCalledTimes(3);
});
test("an expired quote cannot submit", async () => {
	const f = fixture(),
		q = await quote(f);
	const saved = f.state.quotes.get(q.quoteId);
	if (!saved) throw new Error("Missing quote");
	saved.expires = 0;
	await expect(
		imageJobAction(
			{ action: "image_start", quoteId: q.quoteId },
			f.state,
			f.call,
		),
	).rejects.toThrow("expired");
	expect(f.call).toHaveBeenCalledTimes(2);
});
test("status only reads jobs owned by this session and never creates another generation", async () => {
	const f = fixture();
	await expect(
		imageJobAction(
			{ action: "image_check", historyId: "other" },
			f.state,
			f.call,
		),
	).rejects.toThrow("does not own");
	expect(f.call).not.toHaveBeenCalled();
	const q = await quote(f);
	await imageJobAction(
		{ action: "image_start", quoteId: q.quoteId },
		f.state,
		f.call,
	);
	expect(
		await imageJobAction(
			{ action: "image_check", historyId: "job-1" },
			f.state,
			f.call,
		),
	).toMatchObject({
		status: "COMPLETED",
		imageUrl: "https://cdn.openart.ai/generated.png",
	});
	expect(
		f.call.mock.calls.filter((call) => call[0] === "openart_generate_image"),
	).toHaveLength(1);
});
test("invalid reference protocols, unavailable schema and unaffordable quotes cannot submit", async () => {
	const f = fixture();
	await expect(
		imageJobAction(
			{
				...input,
				references: [{ ...reference, url: "http://localhost/private" }],
			},
			f.state,
			f.call,
		),
	).rejects.toThrow();
	expect(f.call).not.toHaveBeenCalled();
	f.call.mockImplementation(async () => ({ jsonSchema: { properties: {} } }));
	await expect(quote(f)).rejects.toThrow("form changed");
	f.call.mockImplementation(async (name) =>
		name === "openart_model_form_get"
			? { jsonSchema: { properties: { prompt: {}, visualReferences: {} } } }
			: {
					items: [
						{
							model: "nano-banana-pro",
							mode: "image2image",
							quantity: 1,
							totalCredits: 40,
							affordable: false,
						},
					],
				},
	);
	await expect(quote(f)).rejects.toThrow("affordable");
});
test("reference discovery strips metadata without rejecting ready OpenArt references", async () => {
	const f = fixture();
	f.call.mockImplementation(async () => ({
		items: [{ visualReference: { ...reference, metadata: { width: 1376 } } }],
	}));
	expect(
		await imageJobAction({ action: "image_references" }, f.state, f.call),
	).toEqual({ references: [reference] });
});
test("MCP decoding supports structured and text results and fails error results", () => {
	expect(mcpData({ structuredContent: { historyId: "job" } })).toEqual({
		historyId: "job",
	});
	expect(
		mcpData({ content: [{ type: "text", text: '{"status":"PENDING"}' }] }),
	).toEqual({ status: "PENDING" });
	expect(() => mcpData({ isError: true, content: [] })).toThrow();
});

test("repeated quotes for the same immutable scene/prompt/reference share a submission identity", async () => {
	const f = fixture();
	const [a, b] = await Promise.all([quote(f), quote(f)]);
	expect(a.quoteId).toBe(b.quoteId);
	await Promise.all([
		imageJobAction(
			{ action: "image_start", quoteId: a.quoteId },
			f.state,
			f.call,
		),
		imageJobAction(
			{ action: "image_start", quoteId: b.quoteId },
			f.state,
			f.call,
		),
	]);
	expect(
		f.call.mock.calls.filter((call) => call[0] === "openart_generate_image"),
	).toHaveLength(1);
});
test("completion without an image is a failure, not a finished illustration", async () => {
	const f = fixture(),
		q = await quote(f);
	await imageJobAction(
		{ action: "image_start", quoteId: q.quoteId },
		f.state,
		f.call,
	);
	f.call.mockImplementation(async () => ({
		historyId: "job-1",
		status: "COMPLETED",
		resources: [],
	}));
	await expect(
		imageJobAction(
			{ action: "image_check", historyId: "job-1" },
			f.state,
			f.call,
		),
	).rejects.toThrow("without an image");
});

test("projects list only generatable projects and scope references and generation", async () => {
	const f = fixture();
	f.call.mockImplementation(async (name: string) =>
		name === "openart_project_list"
			? {
					items: [
						{ id: "p1", name: "Stickman History", canGenerate: true },
						{ id: "p2", name: "Shared view", canGenerate: false },
						{ id: "p3", name: "Personal", isDefault: true, canGenerate: true },
					],
					hasMore: false,
				}
			: { items: [] },
	);
	expect(
		await imageJobAction({ action: "image_projects" }, f.state, f.call),
	).toEqual({
		projects: [
			{ id: "p1", name: "Stickman History", isDefault: false },
			{ id: "p3", name: "Personal", isDefault: true },
		],
	});
	await imageJobAction(
		{ action: "image_references", projectId: "p1" },
		f.state,
		f.call,
	);
	expect(f.call.mock.calls.at(-1)).toEqual([
		"openart_upload_list",
		{ mediaType: "image", limit: 20, projectId: "p1" },
	]);
	await expect(
		imageJobAction(
			{ action: "image_references", projectId: "../x" },
			f.state,
			f.call,
		),
	).rejects.toThrow();

	const g = fixture();
	const q = (await imageJobAction(
		{ ...input, projectId: "p1" },
		g.state,
		g.call,
	)) as { quoteId: string };
	await imageJobAction(
		{ action: "image_start", quoteId: q.quoteId },
		g.state,
		g.call,
	);
	expect(
		g.call.mock.calls.find(([name]) => name === "openart_generate_image")?.[1],
	).toMatchObject({ projectId: "p1" });
	const other = (await imageJobAction(input, g.state, g.call)) as {
		quoteId: string;
	};
	expect(other.quoteId).not.toBe(q.quoteId);
});

function modelFixture(properties: Record<string, unknown>) {
	const state = newImageJobState();
	const call = mock(
		async (name: string, args: Record<string, unknown>): Promise<unknown> =>
			name === "openart_model_form_get"
				? { jsonSchema: { properties } }
				: name === "openart_model_cost"
					? {
							items: [
								{
									model: args.model,
									mode: args.mode,
									quantity: 1,
									totalCredits: args.mode === "image2image" ? 12 : 10,
									affordable: true,
								},
							],
						}
					: { historyId: "job-2", status: "PENDING" },
	);
	return { state, call };
}

test("a chosen model is quoted from its own form, as text-to-image without references", async () => {
	const f = modelFixture({
		prompt: {},
		imageCount: {},
		aspectRatio: { enum: ["1:1", "16:9", "9:16"] },
		quality: {},
	});
	const q = (await imageJobAction(
		{ ...input, references: [], model: "gpt-image-2-5-flare" },
		f.state,
		f.call,
	)) as { quoteId: string; credits: number; model: string };
	expect([q.credits, q.model]).toEqual([10, "gpt-image-2-5-flare"]);
	expect(f.call.mock.calls[0][1]).toEqual({
		model: "gpt-image-2-5-flare",
		mode: "text2image",
	});
	expect(f.call.mock.calls[1][1]).toEqual({
		model: "gpt-image-2-5-flare",
		mode: "text2image",
		params: { prompt: input.prompt, imageCount: 1, aspectRatio: "16:9" },
	});
	await imageJobAction(
		{ action: "image_start", quoteId: q.quoteId },
		f.state,
		f.call,
	);
	expect(f.call.mock.calls[2][1]).toMatchObject({
		model: "gpt-image-2-5-flare",
		mode: "text2image",
	});
});

test("with references a chosen model uses image-to-image and needs a reference field", async () => {
	const f = modelFixture({ prompt: {}, visualReferences: {} });
	const q = (await imageJobAction(
		{ ...input, model: "gpt-image-2-5-flare" },
		f.state,
		f.call,
	)) as { credits: number };
	expect(q.credits).toBe(12);
	expect(f.call.mock.calls[1][1]).toMatchObject({
		mode: "image2image",
		params: { prompt: input.prompt, visualReferences: [reference] },
	});
	const noReferences = modelFixture({ prompt: {} });
	await expect(
		imageJobAction(
			{ ...input, model: "gpt-image-2-5-flare" },
			noReferences.state,
			noReferences.call,
		),
	).rejects.toThrow("reference");
	await expect(
		imageJobAction({ ...input, model: "made-up-model" }, f.state, f.call),
	).rejects.toThrow();
});

test("submitted images do not count towards the open-quote limit, so long runs continue", async () => {
	const f = modelFixture({ prompt: {} });
	for (let index = 0; index < 34; index++) {
		const q = (await imageJobAction(
			{
				...input,
				key: `shot-${index}`,
				references: [],
				model: "gpt-image-2-5-flare",
			},
			f.state,
			f.call,
		)) as { quoteId: string };
		await imageJobAction(
			{ action: "image_start", quoteId: q.quoteId },
			f.state,
			f.call,
		);
	}
	const open = modelFixture({ prompt: {} });
	for (let index = 0; index < 32; index++)
		await imageJobAction(
			{
				...input,
				key: `open-${index}`,
				references: [],
				model: "gpt-image-2-5-flare",
			},
			open.state,
			open.call,
		);
	await expect(
		imageJobAction(
			{
				...input,
				key: "open-33",
				references: [],
				model: "gpt-image-2-5-flare",
			},
			open.state,
			open.call,
		),
	).rejects.toThrow("limit");
});
