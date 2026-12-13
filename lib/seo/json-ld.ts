/** Serialize CMS and review text safely inside an HTML script element. */
export function serializeJsonLd(value: object) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
