// The questions `factframe init` asks when it is run without a folder, in a terminal.
import readline from 'node:readline/promises';
import { FORMATS } from './formats.js';
import { listTemplates } from './init.js';
import { didYouMean } from './suggest.js';
import { TYPOGRAPHY } from './typography.js';

const dim = (text) => (process.stdout.isTTY ? `\x1b[2m${text}\x1b[0m` : text);
const bold = (text) => (process.stdout.isTTY ? `\x1b[1m${text}\x1b[0m` : text);

/**
 * Questions and answers on stdin/stdout. Lines are queued as they arrive, so answers piped in
 * (or typed ahead) are not lost while factframe is busy between two questions.
 */
function prompter(input = process.stdin, output = process.stdout) {
  const terminal = Boolean(input.isTTY && output.isTTY);
  const rl = readline.createInterface({ input, output, terminal });
  const queue = [];
  let waiting = null;
  let closed = false;
  rl.on('line', (line) => (waiting ? (waiting(line), waiting = null) : queue.push(line)));
  rl.on('close', () => {
    closed = true;
    if (waiting) waiting(null);
  });
  return {
    async question(text) {
      // In a terminal, readline must know the prompt, or it erases it when the line is edited.
      if (terminal) {
        rl.setPrompt(text);
        rl.prompt();
      } else {
        output.write(text);
      }
      if (queue.length) {
        const line = queue.shift();
        if (!input.isTTY) output.write(`${line}\n`);
        return line;
      }
      if (closed) throw new Error('No more answers: run factframe init <folder> instead.');
      const line = await new Promise((resolve) => { waiting = resolve; });
      if (line == null) throw new Error('No more answers: run factframe init <folder> instead.');
      if (!input.isTTY) output.write(`${line}\n`);
      return line;
    },
    close: () => rl.close(),
  };
}

/** Ask until the answer is empty (the default), a number from the list, or one of the names. */
async function choose(rl, question, choices, fallback) {
  const names = choices.map((c) => c.name);
  process.stdout.write(`\n${bold(question)}\n`);
  choices.forEach((c, i) => process.stdout.write(`  ${String(i + 1).padStart(2)}. ${c.name.padEnd(18)} ${dim(c.note ?? '')}\n`));
  for (;;) {
    const answer = (await rl.question(`Choose a number or a name ${dim(`(enter: ${fallback})`)}: `)).trim();
    if (!answer) return fallback;
    if (/^\d+$/.test(answer) && choices[Number(answer) - 1]) return choices[Number(answer) - 1].name;
    if (names.includes(answer)) return answer;
    process.stdout.write(`  "${answer}" is not in the list. ${didYouMean(answer, names)}\n`);
  }
}

/** Returns { folder, template, title, format, typography, preview }. */
export async function askInit() {
  const rl = prompter();
  try {
    process.stdout.write(`${bold('New factframe infographic')}\n${dim('Press enter to keep the suggested answer.')}\n`);
    const templates = await listTemplates();
    const template = await choose(rl, 'Start from which template?',
      templates.map((t) => ({ name: t.name, note: `${t.format}, ${t.slides} slide${t.slides > 1 ? 's' : ''}: ${t.description.split('.')[0]}` })), 'carousel');
    const chosen = templates.find((t) => t.name === template);
    const folder = (await rl.question(`\n${bold('Folder to create')} ${dim(`(enter: my-${template})`)}: `)).trim() || `my-${template}`;
    const title = (await rl.question(`${bold('Title')} ${dim('(enter: keep the template\'s)')}: `)).trim() || undefined;
    const format = await choose(rl, 'Format?', Object.entries(FORMATS).map(([name, f]) => ({ name, note: f.label })), chosen.format);
    const typography = await choose(rl, 'Typography?',
      Object.entries(TYPOGRAPHY).map(([name, t]) => ({ name, note: `${t.heading} / ${t.body}: ${t.usage}` })), chosen.typography);
    const open = (await rl.question(`\n${bold('Open the studio now?')} ${dim('(Y/n)')}: `)).trim().toLowerCase();
    return {
      folder,
      template,
      title,
      format: format === chosen.format ? undefined : format,
      typography: typography === chosen.typography ? undefined : typography,
      preview: !open.startsWith('n'),
    };
  } finally {
    rl.close();
  }
}
