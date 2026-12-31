import { mount } from "svelte";
import Demo from "./Demo.svelte";
import { findExample } from "./examples";

// demo.css reads the class
function markFocus(): void {
    document.documentElement.classList.toggle("is-focused", document.hasFocus());
}

window.addEventListener("focus", markFocus);
window.addEventListener("blur", markFocus);

const target = document.getElementById("demo");
if (target === null) {
    throw new Error('demo.html must hold an element with the id "demo"');
}
mount(Demo, { target, props: { example: findExample(new URLSearchParams(location.search).get("example")) } });
