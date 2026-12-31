# Publish a release

1. Set the new version in `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`.
2. Write it to both lock files: run `npm install` in the project folder, and `cargo update --workspace` in `src-tauri/`.
3. Merge the change to `master`, once its checks have passed.
4. Push a tag with that version:

   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```

5. GitHub builds the installers for all three systems and puts them in a draft on the releases page.
6. Try the installers, edit the notes, and publish the draft.

To try the installers without a release, run the "Release" workflow by hand on the Actions page. They are under "Artifacts" of that run for 7 days.

The build stops when the version differs between files, or when `THIRD_PARTY_LICENSES.txt` is out of date.
