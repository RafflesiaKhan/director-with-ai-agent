// Tests run as the local app, as `bun run dev` does; hosted tests clear these flags.
process.env.OPENCUT_LOCAL = "1";
process.env.NEXT_PUBLIC_OPENCUT_LOCAL = "1";
