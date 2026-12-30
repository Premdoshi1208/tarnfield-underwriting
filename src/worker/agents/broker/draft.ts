/** A request to the broker while it is written and checked. */
export interface RequestItem {
  issueId: string;
  /** What has to be asked, worded by the check that found the issue. */
  ask: string;
  /** The same as the language model words it. */
  text: string;
}

export interface RequestDraft {
  subject: string;
  intro: string;
  items: RequestItem[];
  closing: string;
}
