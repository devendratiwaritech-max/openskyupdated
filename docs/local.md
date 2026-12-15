# Run Opensky locally

If you want to say “scroll down” or point to a button without a cloud account, start with **Ollama and Whisper**. If you already use [MonstarX Studio](https://github.com/saadkamal/monstarx-studio), load a vision model there and skip Ollama. If you are signed in to [OpenCode CLI](https://opencode.ai/docs/cli/) or [Gemini CLI](https://geminicli.com/docs/), choose those instead. For live questions about a changing screen, try **MiniCPM Live**.

Once the models are downloaded, the local server routes can run with the internet disconnected. There’s no API key or per-minute charge in Opensky. The local servers run separately from Opensky. Choose one route and follow its setup below.

## Ollama

1. Install [Ollama](https://ollama.com/download), disable its cloud features and start it. Keep the server on this computer.
2. Run `ollama pull qwen3-vl:2b-instruct`. This was the quickest model in my [pointing test](latency.md#local-models).
3. Open **Settings → Connection** in Opensky. Select **Ollama**, choose the installed model, and save. Try `point to the mute button` while the call controls are visible. This phrasing draws a label. It won’t click a guessed coordinate.

Opensky checks the model’s local metadata and vision support before sending an image. A text-only model, a cloud tag or an alias that points to a remote model won’t work. For speech, add Whisper below.

## MonstarX Studio

1. Open [MonstarX Studio](https://github.com/saadkamal/monstarx-studio) on Mac or Windows. Load a model that accepts pictures. I tested **Qwen4 35B-A3B 4-bit** on Apple silicon. Leave network sharing off.
2. Keep the local API on port `8080`. In Opensky choose **MonstarX Studio** and refresh the list. Check that you see the model you loaded. If you change models in Studio, refresh here too.
3. Save and try `highlight the Save button`. For a first test, use a window with sample data.

For fast responses, keep Qwen4 in memory if it fits. In the latest Studio source the 10 GB Memory Saver preset can also read screenshots with compatible Qwen4 weights. It was much slower on my Mac. The 5 GB preset is for text. With Studio 0.6.0, switch Memory Saver off for images.

## OpenCode CLI and Gemini CLI

Opensky can ask a CLI you already use for a desktop plan. It runs the CLI once per step, passes a screenshot and your request, then performs the proposed actions itself after validation. The CLI is asked for a plan only; you can restrict its tools further in the CLI's own settings. Gemini CLI is launched in read-only approval mode.

1. Install and sign in to the CLI you want to use. OpenCode uses the providers configured in its own settings; Gemini CLI uses your Google sign-in.
2. Open **Settings → Connection** in Opensky. Under **On this computer**, select **OpenCode CLI** or **Gemini CLI** and click **Refresh**. Opensky checks that the CLI is installed and offers a model (`anthropic/claude-sonnet-4-5` for OpenCode, `auto` for Gemini CLI). Choose **Custom model…** for another model ID your CLI supports.
3. Save and try `point to the mute button`. Opensky writes each screenshot to a temporary file, calls the CLI, and checks the screen again before the next batch of actions.
4. For voice, start [Whisper](#add-voice-with-whisper) and click **Refresh**. Speech is transcribed on this computer; only the transcript and screenshot reach the CLI's model.

Opensky stores no CLI key of its own, but a CLI call needs network access for the model you selected. Screenshots go to that CLI and its provider, so check their terms before sharing a sensitive window. Opensky removes the temporary image after each call, and **Stop** kills any running CLI process. If the CLI is not found, install it or make sure its launcher is available on your `PATH`, then refresh the connection.

## Add voice with Whisper

I added two optional servers to the [Studio source tree](https://github.com/saadkamal/monstarx-studio/blob/main/docs/opensky.md). You can run either from a terminal without installing the Studio desktop app. They’re separate from the Studio 0.6.0 downloads. For the setup scripts you’ll need Node.js 22.18+ or 24, CMake, a C++ toolchain, curl and tar. I tested the builds on Apple silicon. Windows and Linux builds of these helpers are experimental.

```sh
git clone https://github.com/saadkamal/monstarx-studio.git
cd monstarx-studio
npm run setup:opensky -- whisper
npm run opensky -- whisper
```

Setup builds whisper.cpp and downloads the multilingual `base` model (148 MB). If you already have `base.en`, stop the server, update the Studio checkout and rerun setup. The English-only file stays on disk. The updated helper uses the multilingual model on the next start.

For the larger `small` model (488 MB), run `npm run setup:opensky -- whisper --small` before starting the server. Run setup again without `--small` to switch back. I compared both on [12 short voice commands](benchmarks/whisper.md).

Leave the server running. In Opensky, choose **Settings → Connection** and select Ollama, MonstarX Studio or Vercel AI Gateway. Click **Refresh** and look for **Whisper ready**. In the [source build](../README.md#build-from-source), set **Language** for short requests, or use **Automatic** for language detection. If Whisper has no language code for your choice, use text or a voice provider that understands it.

Allow microphone access and try “scroll down” in a test window. When the transcript matches a built-in command, Opensky skips the screenshot and vision model. With Ollama and Studio, other requests go to the selected local vision model. With Vercel AI Gateway, the transcript and screenshot go to Vercel and the selected provider. The microphone audio stays on your computer.

Whisper can mishear you. A spoken command can click or type as soon as it’s recognized. Stay at the keyboard and use **Stop** to end listening.

## MiniCPM Live

MiniCPM-o 4.5 takes both microphone audio and images. It works on its own, without Whisper, Ollama or a second language model. The experimental integration answers in text. Its replies can’t click or type. You can still type [built-in commands](../README.md#local-commands) yourself.

From the Studio checkout above, run these commands.

```sh
npm run setup:opensky -- minicpm
npm run opensky -- minicpm --memory-saver
```

The model files total about 6.8 GB. Allow extra space for the build. For repeated sessions you can omit `--memory-saver` to keep the model loaded between connections. In a current source build of Studio, **Settings → Advanced → Opensky** also has Load and Unload controls for both servers. Choose one way to start each server.

Choose **MiniCPM Live** in Opensky and start listening. Ask “What color is the button now?” as you switch windows. Opensky sends one second of audio and one JPEG at a time, including during silence. **Stop** closes the session. In Memory Saver this releases the model. Stop the terminal server with Ctrl+C when you’re finished.

## Local services and privacy

| Service | Default address | Port override in Opensky |
| --- | --- | --- |
| Ollama | `127.0.0.1:11434` | `OPENSKY_OLLAMA_PORT` |
| MonstarX Studio | `127.0.0.1:8080` | `OPENSKY_STUDIO_PORT` |
| Whisper | `127.0.0.1:8178` | `OPENSKY_WHISPER_PORT` |
| MiniCPM | `127.0.0.1:9060` | `OPENSKY_MINICPM_PORT` |

Overrides change the client port only. Use trusted local services. Loopback keeps traffic on this computer, but other programs on it could impersonate a service. Opensky rejects redirects and requires Studio’s restricted MiniCPM build. That server uses temporary media files. An interrupted process can leave files behind. [Read the privacy notes](../SECURITY.md) before sharing a sensitive window.

If the model list is empty, start the server and refresh the connection. If you see **Text only**, check Whisper. For MiniCPM, unload other large models and give the first connection time to load the weights. No local route automatically falls back to a cloud provider.
