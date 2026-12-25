import { directorProviders } from "@/director/models";

export const keyProviders = {
	...directorProviders,
	gemini: { label: "Google Gemini", key: "GEMINI_API_KEY" },
	elevenlabs: { label: "ElevenLabs", key: "ELEVENLABS_API_KEY" },
	freesound: { label: "Freesound", key: "FREESOUND_API_KEY" },
	pexels: { label: "Pexels", key: "PEXELS_API_KEY" },
	pixabay: { label: "Pixabay", key: "PIXABAY_API_KEY" },
	klipy: { label: "KLIPY", key: "KLIPY_API_KEY" },
	youtube: { label: "YouTube Data API", key: "YOUTUBE_API_KEY" },
} as const;
export type KeyProvider = keyof typeof keyProviders;
export const providerIds = Object.keys(keyProviders) as KeyProvider[];
export const keyHeader = (provider: KeyProvider) => `X-OpenCut-Key-${provider}`;
export const hostedUnavailable =
	"Still under development for the hosted version — available in the local app";
export const validKey = (key: string) => /^[!-~]{1,2048}$/.test(key);
