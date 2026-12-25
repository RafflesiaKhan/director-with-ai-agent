import { effectsRegistry } from "../registry";
import { blurEffectDefinition } from "./blur";
import { colorFilterEffectDefinition } from "./color-filter";

const defaultEffects = [blurEffectDefinition, colorFilterEffectDefinition];

export function registerDefaultEffects(): void {
	for (const definition of defaultEffects) {
		if (effectsRegistry.has(definition.type)) {
			continue;
		}
		effectsRegistry.register(definition.type, definition);
	}
}
