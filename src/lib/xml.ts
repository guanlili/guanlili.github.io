// Text that goes into hand-written XML. The RSS feeds assemble some elements
// as strings, and the feed library parses those strings before writing them,
// so a bare & or < would break the parse.
export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
