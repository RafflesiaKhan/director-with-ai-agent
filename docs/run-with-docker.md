# Run Classic on your computer

You need an internet connection and room for a large image and temporary build files (the tested ARM64 image was 4.77 GB). Docker installs the editor and its media tools. The first build can take several minutes.

## Start here

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [Git](https://git-scm.com/downloads). Open Docker Desktop and wait for the engine to start. Give Docker 8 GB of memory if you can; the build fails with 2 GB. On Mac the limit is in **Settings → Resources**. On Windows with WSL 2 it is the `memory` line in your `.wslconfig` file, and is normally half of your computer's memory.
2. Open Terminal on Mac or PowerShell on Windows. Run these lines one at a time.

   ```sh
   git clone https://github.com/RafflesiaKhan/opencut-director-with-ai-agent.git
   cd opencut-director-with-ai-agent
   ```

3. Make a private settings file **once**. Skip this step if you already have a file named `.env`.

   On Mac, run `cp docker/.env.example .env` and then `open -e .env`. On Windows, run `Copy-Item docker/.env.example .env` and then `notepad .env`.

4. Paste each key after its matching equals sign. Save as plain text with the exact filename `.env`. Leave unused lines empty. You can try editing without any keys. Keep this file private. The editor uses your provider accounts and calls can cost money.
5. In that same terminal run

   ```sh
   docker compose up
   ```

6. When the terminal says **Ready**, open [Classic](http://localhost:3102) or go straight to [Projects](http://localhost:3102/projects). Leave the terminal open. Only this computer can connect through the published port.

## Choose your features

| Setting | What it enables |
| --- | --- |
| OPENAI_API_KEY | OpenAI chat and image generation |
| ANTHROPIC_API_KEY | Claude chat and Claude-directed HyperFrames |
| XAI_API_KEY or MOONSHOT_API_KEY | Grok or Kimi chat and HyperFrames |
| DEEPSEEK_API_KEY | DeepSeek for HyperFrames only |
| GEMINI_API_KEY | Gemini text, images and speech |
| ELEVENLABS_API_KEY | ElevenLabs voices |
| PEXELS_API_KEY or PIXABAY_API_KEY | Stock photos and footage |
| FREESOUND_API_KEY | Sound effects |
| KLIPY_API_KEY | Animated GIF search |
| YOUTUBE_API_KEY | YouTube Data API metadata |
| OPENAI_ADMIN_KEY or ANTHROPIC_ADMIN_KEY | Optional organization billing totals. Leave blank for the local Usage ledger. |

The browser may show **Your API keys** for hosted use. Even if a message mentions .env.local, put Docker keys in `.env`. After changing them, stop the editor and run `docker compose up --force-recreate`. Whisper downloads caption models in the browser. Link imports depend on the source site allowing downloads.

OpenArt is optional. This image has no OpenArt CLI or verified headless login. The host computer’s sign-in is separate. Voice Studio requires a separate service reachable at `VOICESTUDIO_URL`. Leave it blank if you do not run that service.

## Stop, reopen and update

Press **Ctrl+C** in the terminal to stop. Next time, open Docker Desktop, open a terminal in the same folder and run `docker compose up`.

To update, stop the editor and run `git pull && docker compose up --build`. In older Windows PowerShell, run `git pull` first and only run `docker compose up --build` if it succeeds.

## Keep your work safe

Classic saves local projects, media, brand files, link imports, HyperFrames renders and Usage records in the Docker volume called `workspace` inside this Compose project. Docker Desktop shows it under **Volumes** with the folder name as a prefix. Keep the same folder name. A renamed or second checkout can open a different volume. Keep the same browser and address for browser preferences and earlier browser-only data.

To copy the server files out, close the editor tab and run `docker compose cp editor:/workspace ./classic-backup` before stopping the container. Choose a new destination for each backup. Keep backups private. Avoid **Delete volume**, Docker factory resets and `docker compose down -v` because these can erase the workspace.

If the page does not open, check Docker Desktop is running, then use `docker compose ps` in another terminal in the same folder. Look for **healthy**. If port 3102 is busy, stop the other copy first. If the build cannot download packages or fonts, check your internet connection and retry with `docker compose up --build`.

If the build stops with **cannot allocate memory**, raise Docker's memory limit (step 1) and run `docker compose up --build` again.

If the editor stops during rendering, run `docker compose ps -a`. Exit 137 can mean Docker ran out of memory. Finish other builds, give Docker more memory if available and run `docker compose up` again. A 6 GB test VM ran out of memory during a simultaneous second architecture build and render. You only need the normal build for your computer.
