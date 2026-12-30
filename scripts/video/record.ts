/**
 * Records the presentation in the running application.
 *
 *   npx tsx scripts/video/record.ts --base https://…      film, narrate and join
 *   npx tsx scripts/video/record.ts --base … --rehearse   play every scene quickly and without sound
 *
 * The voice is Kokoro, an open speech model that runs on this computer. KOKORO_HOME
 * holds its two model files and a Python environment with kokoro-onnx and soundfile.
 */
import { execFile } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { showCard } from './cards';
import { compose, type Caption } from './compose';
import { Stage, type Clip, type Cue } from './stage';
import { NARRATION, perform, SCENES, type LineId, type Scene } from './story';

const run = promisify(execFile);
const { values: flags } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:5181' }, out: { type: 'string', default: 'artifacts' }, voice: { type: 'string', default: 'chatterbox' },
    speed: { type: 'string', default: '1.0' }, rehearse: { type: 'boolean', default: false },
  },
});
const ROOT = new URL('../..', import.meta.url).pathname.replaceAll('%20', ' ');
const OUT = join(ROOT, flags.out);
const WORK = join(tmpdir(), 'tarnfield-film');
const KOKORO = process.env.KOKORO_HOME ?? join(homedir(), '.tarnfield-underwriting/tts');
const lines = Object.entries(NARRATION) as Array<[LineId, { text: string; spoken?: string }]>;

async function speak(): Promise<Clip[]> {
  if (flags.rehearse) return lines.map(([id, { text }]) => ({ id, text, file: '', seconds: 0.4 }));
  const list = join(WORK, 'clips.json');
  await writeFile(list, JSON.stringify(lines.map(([id, { text, spoken }]) => ({ id, text: spoken ?? text, voice: flags.voice, speed: Number(flags.speed) }))));
  await run(join(KOKORO, '.venv/bin/python'), [new URL('narrate.py', import.meta.url).pathname.replaceAll('%20', ' '), list, join(WORK, 'voice'), KOKORO], { maxBuffer: 16 * 1024 * 1024 });
  const spoken = JSON.parse(await readFile(list.replace('.json', '.durations.json'), 'utf8')) as Record<string, { file: string; seconds: number }>;
  return lines.map(([id, { text }]) => ({ id, text, ...spoken[id]! }));
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function printedScript(starts: Map<Scene, number>, seconds: number): string {
  return `# Presentation script

The narration of [Tarnfield_Final_Demo.mp4](Tarnfield_Final_Demo.mp4) and [Tarnfield_Demo.mp4](Tarnfield_Demo.mp4), in the order it is spoken. Running time ${clock(seconds)}. The narration is generated locally with the open-source Chatterbox TTS voice-cloning model using Prem Doshi's voice recording and is identified as AI narration in the film. Everything between the opening and closing cards was recorded in the running application.

A version to present in person, in the first person, is in [Personal_Presentation_Script.md](Personal_Presentation_Script.md).

${SCENES.map((scene) => `## ${clock(starts.get(scene) ?? 0)} ${scene.title}\n\n*On screen: ${scene.shows}*\n\n${scene.lines.map((id) => NARRATION[id].text).join('\n\n')}`).join('\n\n')}
`;
}

async function main(): Promise<void> {
  await rm(join(WORK, 'strips'), { recursive: true, force: true });
  await Promise.all([mkdir(WORK, { recursive: true }), mkdir(OUT, { recursive: true })]);
  const film = join(WORK, 'film.mp4');
  const stage = await Stage.open(flags.base, film, await speak());
  if (flags.rehearse) stage.page.setDefaultTimeout(10_000);
  const problems: string[] = [];
  stage.page.on('pageerror', (error) => problems.push(error.message));
  stage.page.on('response', (response) => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });

  // The visitor's workspace is created before the camera runs, and the code of the viewers is loaded.
  await stage.page.goto('/submissions/SUB-10482?tab=details');
  await stage.page.getByTestId('fact').first().waitFor();
  await showCard(stage.page, 'title');

  const starts = new Map<Scene, number>();
  await stage.roll();
  let current = '';
  await perform(stage, (scene) => { current = scene.title; starts.set(scene, stage.now); console.log(`${clock(stage.now)} ${scene.title}`); }).catch(async (error: unknown) => {
    await stage.page.screenshot({ path: join(WORK, 'stopped.png') });
    throw new Error(`Stopped in "${current}". See ${join(WORK, 'stopped.png')}.`, { cause: error });
  });
  const { seconds, cues } = await stage.cut();
  if (problems.length) console.log(`The page reported:\n${problems.join('\n')}`);
  if (flags.rehearse) { console.log(`Rehearsed in ${clock(seconds)}. Film without sound: ${film}`); return; }

  const output = join(OUT, 'Tarnfield_Final_Demo.mp4');
  const captions = await compose(film, cues, seconds, WORK, output, join(OUT, 'Presentation_Captions.srt'));
  await copyFile(output, join(OUT, 'Tarnfield_Demo.mp4'));
  await writeFile(join(OUT, 'Presentation_Script.md'), printedScript(starts, seconds));
  await report(output, cues, captions);
}

async function report(output: string, cues: Cue[], captions: Caption[]): Promise<void> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,channels:format=duration', '-of', 'json', output]);
  const { streams, format } = JSON.parse(stdout) as { streams: Array<{ codec_name: string }>; format: { duration: string } };
  const { size } = await stat(output);
  console.log(`${output}\n${clock(Number(format.duration))}, ${(size / 1_048_576).toFixed(1)} MB, ${streams.map((stream) => stream.codec_name).join(' and ')}, ${cues.length} narration clips, ${captions.length} captions.`);
}

await main();
