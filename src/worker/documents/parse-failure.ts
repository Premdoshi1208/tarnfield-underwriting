import type { ParseErrorCode } from '../contracts';

/** A file that cannot be read, with a message the sender can act on. Never leaves this module. */
export class ParseFailure extends Error {
  override readonly name = 'ParseFailure';

  constructor(
    readonly code: ParseErrorCode,
    message: string,
  ) {
    super(message);
  }
}
