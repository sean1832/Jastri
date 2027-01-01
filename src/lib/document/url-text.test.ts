import { expect, test } from "vitest";
import { isUrlStart, readUrl } from "./url-text";

test.each([
    ["https://example.com/menu?day=1#lunch", "https://example.com/menu?day=1#lunch"],
    ["http://localhost:8080", "http://localhost:8080/"],
    ["http://[::1]/", "http://[::1]/"],
    ["HTTPS://Example.com/Menu", "https://example.com/Menu"],
    ["https://example.com/caf\u00e9", "https://example.com/caf%C3%A9"],
    ['https://example.com/"a"', "https://example.com/%22a%22"],
])("takes %s for a web address", (text, url) => {
    expect(readUrl(text)).toBe(url);
});

test.each([
    "",
    "example.com",
    "www.example.com",
    "/menu",
    "https://",
    "https:example.com",
    "https:///example.com",
    "https://example.com:99999",
    " https://example.com",
    "https://example.com\n",
    "https://example.com/a b",
    "mailto:cafe@example.com",
    "file:///C:/Windows/System32/calc.exe",
    "javascript:alert(1)",
    "javascript:alert(1)//https://example.com",
    "ms-settings:display",
])("does not take %j for a web address", (text) => {
    expect(readUrl(text)).toBeNull();
});

test.each(["", "h", "HTTP", "https:/", "https://", "https://exa"])(
    "takes %j for the start of a web address",
    (text) => {
        expect(isUrlStart(text)).toBe(true);
    },
);

test.each(["example", "ftp://", "httpx", "https://a b"])("does not take %j for the start of a web address", (text) => {
    expect(isUrlStart(text)).toBe(false);
});
