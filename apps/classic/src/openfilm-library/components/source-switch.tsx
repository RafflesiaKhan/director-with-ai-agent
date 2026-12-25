"use client";

import { Button } from "@/components/ui/button";

/** A row of buttons of which one is on. */
export function SourceSwitch<T extends string>({
	label,
	options,
	value,
	onChange,
}: {
	label: string;
	options: { id: T; name: string }[];
	value: T;
	onChange: (value: T) => void;
}) {
	return (
		<fieldset className="relative flex shrink-0 gap-1 rounded-lg bg-muted/40 p-1">
			<legend className="sr-only">{label}</legend>
			{options.map((option) => (
				<Button
					key={option.id}
					type="button"
					variant={value === option.id ? "secondary" : "ghost"}
					size="sm"
					className="h-8 flex-1"
					aria-pressed={value === option.id}
					onClick={() => onChange(option.id)}
				>
					{option.name}
				</Button>
			))}
		</fieldset>
	);
}
