# Recording guide

How to record the presentation yourself, and how to remake the AI-narrated version.

## Which video to submit

The challenge asks the candidate to present to the client. [Tarnfield_Demo.mp4](Tarnfield_Demo.mp4) is a complete walkthrough of the real application, but its voice is generated and says so on every frame. It may not count as presenting personally. Recording your own voice takes about half an hour, and there are two ways to do it.

| | Effort | Result |
|---|---|---|
| **A. Record yourself with the app** (recommended) | 30 to 45 minutes | Your voice, your pace, your clicks, and your face if you like |
| **B. Speak over the existing film** | 15 to 20 minutes | Your voice over the finished picture |

## A. Record yourself with the app

**Set up**
1. Open the live application in Chrome. Use a window of its own at 1440 by 900 or larger, with 100% zoom and no bookmarks bar.
2. Choose *Reset demo* at the bottom left, so the submissions are as described in the script.
3. Close the walkthrough panel if it is open. Stay with Priya Raman.
4. Turn on Do Not Disturb. Close other tabs.
5. Use a headset or a quiet room. Record ten seconds and listen to them.

**Record**
- On a Mac, press Command, Shift and 5, choose *Record Selected Portion*, and pick your microphone under *Options*. Loom and Zoom work as well.
- Follow [your script](Personal_Presentation_Script.md). It lists every click.
- Do one full rehearsal first. The agents need under a minute to prepare a file. The script has something to say during that time.
- If you make a mistake, pause, and repeat the sentence. Cut it later.

**If something takes longer than expected**
- The agents are still working: keep talking about what they do. The list on the screen shows each step.
- The daily AI allowance is used up: the banner at the top says so. It resets at 4 PM Pacific. Prepared submissions such as Orrin Cold Storage (SUB-10479) still work, including the broker reply.
- You clicked something wrong: *Reset demo* takes two seconds.

## B. Speak over the existing film

1. Play the film without sound and read [the script](Presentation_Script.md) along with it. The times are next to each heading.
2. Record your voice in one go, for example with QuickTime Player, *New Audio Recording*. Save it as `voice.m4a`.
3. Replace the sound:

   ```bash
   ffmpeg -i Tarnfield_Demo.mp4 -i voice.m4a -map 0:v -map 1:a -c:v copy -c:a aac -b:a 160k -shortest My_Presentation.mp4
   ```

4. The strip at the bottom says "AI-generated narration". Cut it off, because it is no longer true:

   ```bash
   ffmpeg -i My_Presentation.mp4 -vf "crop=1920:996:0:0" -c:v libx264 -crf 19 -preset slow -c:a copy My_Presentation_Final.mp4
   ```

## Before you upload

- [ ] Shorter than 10 minutes and smaller than 500 MB
- [ ] MP4, H.264 picture, AAC sound
- [ ] Watched once from start to finish, with sound
- [ ] No private tabs, messages or names on the screen
- [ ] The link to the live application opens in a private window

## Remake the AI-narrated film

The film is recorded by a script that operates the real application. It needs Node, ffmpeg and the Kokoro speech model, which runs on the computer and costs nothing.

```bash
npm install
npx playwright install chromium
npx tsx scripts/video/record.ts --base https://<the live address> --rehearse   # every scene, quickly, without sound
npx tsx scripts/video/record.ts --base https://<the live address>              # the real recording
```

The speech model is set up once:

```bash
mkdir -p ~/.tarnfield-underwriting/tts && cd ~/.tarnfield-underwriting/tts
uv venv --python 3.12 .venv && VIRTUAL_ENV=$PWD/.venv uv pip install kokoro-onnx soundfile
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
```

What is said and shown is in `scripts/video/story.ts`. The voice is `af_heart` from Kokoro, which is published under the Apache 2.0 license. It imitates nobody.
