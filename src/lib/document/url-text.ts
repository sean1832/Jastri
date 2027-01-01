const WEB_ADDRESS = /^https?:\/\/[^\s/?#\\]\S*$/i; // the reader of the browser also takes "http:example.com" and spaces around
const WEB_ADDRESS_START = /^https?:\/\/\S*$/i;
const SCHEMES = ["http://", "https://"];

/**
 * Address of a web page in a text.
 *
 * @param text - Text such as `https://example.com/menu`.
 * @returns Address in its standard form, with a lowercase host and escaped special characters. Null for any other text,
 * such as `example.com` or `mailto:cafe@example.com`.
 */
export function readUrl(text: string): string | null {
    if (!WEB_ADDRESS.test(text)) {
        return null;
    }
    try {
        return new URL(text).href;
    } catch {
        return null; // such as a port above 65535
    }
}

/**
 * Whether more typing can turn a text into a web address.
 *
 * @param text - Text to check.
 * @returns True for the start of an address, such as `htt` or `https://`, and for an empty text.
 */
export function isUrlStart(text: string): boolean {
    const isInScheme = SCHEMES.some((scheme) => scheme.startsWith(text.toLowerCase()));
    return isInScheme || WEB_ADDRESS_START.test(text);
}
