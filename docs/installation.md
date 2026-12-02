# Install Hermes Rich Text Composer

Use a [verified Hermes Desktop build](compatibility.md). All versions share the same plugin ID. Keep one installed copy per Desktop instance. Existing users should exit Hermes and back up the previous plugin folder outside the Desktop plugin directory before replacing it.

## From GitHub

1. In Hermes Desktop, open **Capabilities → Plugins → Install from Git**.
2. Paste the [repository HTTPS address](https://github.com/ShepardYannis/hermes-rich-text-composer), then select **Review repository**.
3. Confirm the Desktop plugin and the intended revision. Use the full release SHA if the client offers a commit field. If it only offers **Latest commit**, verify the default branch matches the intended release. Choose **Install**, then enable the plugin if prompted.
4. Open **Rich text editor** above the native message input. Install version **1.0.0**. 

## From ZIP

1. Download the release ZIP and matching SHA-256 file from [GitHub Releases](https://github.com/ShepardYannis/hermes-rich-text-composer/releases). Run `Get-FileHash -Algorithm SHA256 <ZIP>` and compare the digest.
2. Exit Hermes. Extract into the target instance’s Desktop plugin directory. Confirm that `<Hermes home>/desktop-plugins/hermes-rich-text-composer/` contains `plugin.js` and `plugin.yaml`. Windows native Hermes usually uses `%LOCALAPPDATA%\hermes`. If the instance sets `HERMES_HOME`, use that location.
3. Restart Hermes and check **Capabilities → Plugins**. Enable **Hermes Rich Text Composer** and open its panel. Keep the ZIP as a rollback copy.

The ZIP contains the compiled plugin. Installation uses the Hermes Desktop plugin directory and the native plugins panel. For removal, disable the plugin, exit Hermes, move its plugin directory outside `desktop-plugins`, then restart. Keep the instance data if you plan to recover its drafts.

## Upgrade from previous version or roll back

Export important rich drafts as Markdown and save a copy of unsent native text in a trusted location. Quit Desktop, back up the instance data and copy the entire installed previous version plugin folder outside the plugin directory. Keep that backup private. Install 1.0.0 in its own clean folder under the original plugin ID. Restart, verify the version, then test opening, recovery and append with synthetic text.

To roll back, export work created after upgrading. Quit Desktop, move the 1.0.0 folder outside the plugin directory and restore the saved previous version folder under its original name. Restart and verify the version. Older releases may not display newer drafts. Restore backed-up instance data only into a separate instance to recover older work without overwriting newer edits.
