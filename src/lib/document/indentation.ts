const DEFAULT_INDENTATION = "  "; // 2 spaces

/** Returns the spaces or tab that indent one level of a JSON file. */
export function readIndentation(text: string): string {
  const firstIndentedLine = /\n([ \t]+)\S/.exec(text); // \S skips blank lines
  if (firstIndentedLine === null) {
    return DEFAULT_INDENTATION;
  }
  return firstIndentedLine[1]; // the part in brackets
}
