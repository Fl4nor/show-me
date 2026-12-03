# Changelog

## 0.5.0

- Write research reports with ordered findings, cited web and repository sources, and typed data tables. Eligible comparisons and dated series include offline charts.
- Record acceptance criteria and link them to checks, diffs, and other report evidence.
- Open local reports with `showme view` to launch original evidence in the system’s default apps.
- Give report content more room by removing the Report details sidebar. Generation and Git metadata remain in each report’s `metadata.json`.

## 0.4.0

- Collapse Contents and Report details independently to give the report more room.
- Improve Mermaid diagram contrast in light and dark themes. Wide diagrams keep readable labels at the default zoom and can fit to the panel on demand.
- Keep diagram controls visible in fullscreen and preserve the selected zoom.
- Add `showme version` and improve upgrades for existing user-local installs.
- Install the bundled skill with `showme skill install <agent>` and refresh existing user-level skills during upgrades.

## 0.3.0

- Ship standalone Go executables for Linux, macOS, and Windows on x64 and ARM64.
- Render Mermaid and changes offline with embedded QuickJS.
- Publish reports and update the hub under a lock. Existing reports, manifests, checks, and Codex skill files remain usable.

## 0.2.0

- Added Windows x64 and ARM64 builds with PowerShell and Git Bash installers.
- Packaged downloads as ZIP files on Windows and tarballs on Linux and macOS.
- Refreshed report branding, example screenshots, and the demo.
