# Upstream

- Source: https://github.com/czlonkowski/blender-web-3d-skill
- Commit: 858762f1add7f1d9f5dcb1fb1d0b55f71906bf0d
- License: MIT (see LICENSE in the upstream repository; copy in .claude/skills/_licenses/blender-web-3d-skill.LICENSE)
- Installed: 2026-12-07 for Night Express (trial branch feature/train-art-claude-trial)
- Reviewed: SKILL.md, references and scripts read; no network calls, installers, eval/exec or privileged commands found.
- Local modifications: removed assets/viewer (Vite + three r186 template, package-lock, station.glb) because it pins a different three version and needs npm; Blender scripts and references kept unchanged.
