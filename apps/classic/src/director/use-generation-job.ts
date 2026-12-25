"use client";

import { journalStorage } from "@/services/storage/local-workspace";
import { useEffect, useMemo, useState } from "react";
import type { z } from "zod";
import { generationChanged } from "./generation-state";
export function useGenerationJob<T>(key: string, schema: z.ZodType<T>) {
	const [state, setState] = useState<{
		key: string;
		raw: string | null;
		error: string;
	}>({ key: "", raw: null, error: "" });
	useEffect(() => {
		let disposed = false,
			sequence = 0;
		const storage = journalStorage();
		const refresh = async () => {
			const request = ++sequence;
			try {
				const raw = await storage.getItem(key);
				if (!disposed && request === sequence)
					setState({ key, raw, error: "" });
			} catch {
				if (!disposed && request === sequence)
					setState({
						key,
						raw: null,
						error:
							"Generation history cannot be read. Inspect provider history before continuing.",
					});
			}
		};
		void refresh();
		window.addEventListener(generationChanged, refresh);
		window.addEventListener("storage", refresh);
		window.addEventListener("focus", refresh);
		return () => {
			disposed = true;
			window.removeEventListener(generationChanged, refresh);
			window.removeEventListener("storage", refresh);
			window.removeEventListener("focus", refresh);
		};
	}, [key]);
	return useMemo(() => {
		if (state.key !== key) return { job: undefined, error: "", loaded: false };
		try {
			return {
				job: state.raw ? schema.parse(JSON.parse(state.raw)) : undefined,
				error: state.error,
				loaded: true,
			};
		} catch {
			return {
				job: undefined,
				error: "Generation history is invalid. No new submission will run.",
				loaded: true,
			};
		}
	}, [state, key, schema]);
}
