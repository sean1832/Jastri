fn main() {
    println!("cargo:rerun-if-changed=icons"); // tauri_build does not watch them, the exe keeps the old icon
    tauri_build::build()
}
