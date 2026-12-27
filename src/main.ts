import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";
import { startProfile } from "./lib/window/profile";

const target = document.getElementById("app");
if (target === null) {
    throw new Error('index.html must hold an element with the id "app"');
}
if (import.meta.env.MODE !== "production") {
    startProfile();
}
mount(App, { target });
