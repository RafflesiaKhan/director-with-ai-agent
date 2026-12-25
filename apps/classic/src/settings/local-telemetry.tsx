"use client";

import { useSyncExternalStore } from "react";
import Script from "next/script";
import { BotIdClient } from "botid/client";
import { isLocalWorkspace } from "@/services/storage/local-workspace";

const subscribe = () => () => {};

export function LocalTelemetry({ disabled }: { disabled: boolean }) {
	const local = useSyncExternalStore(subscribe, isLocalWorkspace, () => false);
	if (!local) return null;
	return (
		<>
			<BotIdClient protect={[{ path: "/none", method: "GET" }]} />
			<Script
				src="https://cdn.databuddy.cc/databuddy.js"
				strategy="afterInteractive"
				async
				data-client-id="UP-Wcoy5arxFeK7oyjMMZ"
				data-disabled={disabled}
				data-track-attributes={false}
				data-track-errors={true}
				data-track-outgoing-links={false}
				data-track-web-vitals={false}
				data-track-sessions={false}
			/>
		</>
	);
}
