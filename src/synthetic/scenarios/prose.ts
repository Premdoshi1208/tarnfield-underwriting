/**
 * Template tag for email bodies. The text can be indented with the code around
 * it: the opening and closing lines and the shared indentation are removed.
 */
export function prose(strings: TemplateStringsArray): string {
  const lines = strings[0]!.split('\n').slice(1, -1);
  const indents = lines.filter((line) => line.trim() !== '').map((line) => line.search(/\S/));
  const shared = Math.min(...indents);
  return lines.map((line) => line.slice(shared)).join('\n');
}
