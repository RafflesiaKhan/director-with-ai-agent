import { expect, test } from "bun:test";
import { freesoundSource } from "./freesound";

const sound = {
	id: 7,
	name: "Rain.wav",
	username: "sam",
	duration: 2,
	previewUrl: "https://cdn.freesound.org/7.mp3",
};

test("a web sound keeps a credit only when its licence needs one", () => {
	const by = "https://creativecommons.org/licenses/by/4.0/";
	expect(freesoundSource({ ...sound, license: by })?.attribution).toBe(
		`Rain.wav — sam. CC BY: ${by} Source: https://freesound.org/s/7/`,
	);
	const nc = "https://creativecommons.org/licenses/by-nc/4.0/";
	expect(freesoundSource({ ...sound, license: nc })?.license).toContain(
		"non-commercial",
	);
	const zero = "http://creativecommons.org/publicdomain/zero/1.0/";
	expect(freesoundSource({ ...sound, license: zero })?.attribution).toBe(
		undefined,
	);
});
