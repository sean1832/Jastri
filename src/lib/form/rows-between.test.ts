import { expect, test } from "vitest";
import { findBetween } from "./rows-between";
import type { PageNode, PagePlace } from "./rows-between";

/** Element with a name, for a page without a browser. */
class NamedNode implements PageNode<NamedNode> {
    parentElement: NamedNode | null = null;

    constructor(
        readonly name: string,
        readonly children: readonly NamedNode[] = [],
    ) {
        for (const child of children) {
            child.parentElement = this;
        }
    }

    get firstElementChild(): NamedNode | null {
        return this.children[0] ?? null;
    }

    get nextElementSibling(): NamedNode | null {
        const siblings = this.parentElement?.children ?? [];
        return siblings[siblings.indexOf(this) + 1] ?? null;
    }

    contains(other: NamedNode | null): boolean {
        return other === this || this.children.some((child) => child.contains(other));
    }
}

const NAMES = ["form", "a", "open", "heading", "rows", "b", "c", "add in open", "d", "add"] as const;
type Name = (typeof NAMES)[number];

/** Row a, an open object with the rows b and c, row d, and an Add button. */
function buildPage(): Record<Name, NamedNode> {
    const rows = new NamedNode("rows", [new NamedNode("b"), new NamedNode("c"), new NamedNode("add in open")]);
    const open = new NamedNode("open", [new NamedNode("heading"), rows]);
    const form = new NamedNode("form", [new NamedNode("a"), open, new NamedNode("d"), new NamedNode("add")]);
    const [a, , d, add] = form.children;
    const [b, c, addInOpen] = rows.children;
    return { form, a, open, heading: open.children[0], rows, b, c, "add in open": addInOpen, d, add };
}

function listNames(start: PagePlace<NamedNode>, end: PagePlace<NamedNode>): string[][] {
    const { whole, left, entered } = findBetween(start, end);
    return [whole, left, entered].map((nodes) => nodes.map(({ name }) => name));
}

test("lists the rows between two places in the same object", () => {
    const { form, a, open, add } = buildPage();
    expect(listNames({ parent: form, before: open }, { parent: form, before: add })).toEqual([["open", "d"], [], []]);
    expect(listNames({ parent: form, before: a }, { parent: form, before: a })).toEqual([[], [], []]);
});

test("goes into an open object, and lists only its rows before the place", () => {
    const { form, open, rows, c } = buildPage();
    expect(listNames({ parent: form, before: open }, { parent: rows, before: c })).toEqual([
        ["heading", "b"],
        [],
        ["open", "rows"],
    ]);
});

test("leaves an open object, and lists its rows after the place", () => {
    const { form, rows, c, add } = buildPage();
    expect(listNames({ parent: rows, before: c }, { parent: form, before: add })).toEqual([
        ["c", "add in open", "d"],
        ["rows", "open"],
        [],
    ]);
});

test("ends at the last place of an object without an Add button", () => {
    const { form, d, add, rows, b } = buildPage();
    expect(listNames({ parent: rows, before: b }, { parent: rows, before: null })[0]).toEqual([
        "b",
        "c",
        "add in open",
    ]);
    expect(listNames({ parent: form, before: d }, { parent: form, before: null })[0]).toEqual([d.name, add.name]);
});

test("stops at the end of the page when the places are the wrong way round", () => {
    const { form, a, add } = buildPage();
    expect(listNames({ parent: form, before: add }, { parent: form, before: a })[0]).toEqual(["add"]);
});
