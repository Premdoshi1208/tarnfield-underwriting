import { ParseFailure } from './parse-failure';

/** About 200 full pages. An index of a longer text would take more memory than the runtime has. */
const MAX_CHARACTERS = 1_000_000;
const MAX_LINES = 50_000;

/** Counts the text of a file while it is read, because a small file can unpack to more text than fits into memory. */
export class TextMeter {
  #characters = 0;
  #lines = 0;

  /** Adds a line, a cell or a separately placed piece of text. Throws when the file holds too much. */
  add(text: string): void {
    this.#characters += text.length;
    this.#lines += 1;
    if (this.#characters <= MAX_CHARACTERS && this.#lines <= MAX_LINES) return;
    const [characters, lines] = [MAX_CHARACTERS, MAX_LINES].map((limit) => limit.toLocaleString('en-US'));
    throw new ParseFailure('too_large', `The file holds too much text. The limits are ${characters} characters and ${lines} lines. Send only the part that matters.`);
  }
}
