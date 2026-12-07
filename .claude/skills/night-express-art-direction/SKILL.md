---
name: night-express-art-direction
description: Night Express art direction — HD-2D (Octopath Traveler-like) depth, luxury night-train interiors, mahogany/velvet/brass materials, amber interior light against blue-teal snowfield. Use before modelling, texturing, lighting, camera, UI or VFX work for Night Express (train/, assets/train/), when judging visual quality, or when asked about 아트 방향/분위기/재질/조명/색.
license: project-internal
---

# Night Express — art direction

Authority: `docs/train/PROJECT_BIBLE.md`, `train/specs/LOUNGE_CAR_SPEC.md` (§4 lighting, §5 materials), `train/specs/CAPTURE_SPEC.md`, `docs/train/CONTRACTS.md`. This skill summarises them; if they disagree, the docs win. All numbers are test values until measured on real captures.

## The look in one sentence
A snow-night luxury express rendered as **pixel-art characters standing in real 3D dioramas**: a warm amber, candle-lit interior (mahogany, wine velvet, brass, green-teal damask) seen through windows onto a cold blue-teal snowfield — warm vs cool is the main contrast on every screen.

## Non-negotiables
- **Tilt-shift diorama depth**: ortho or 24° perspective camera at 18–48° pitch (candidates 38/43/48 plus 18/22), shallow depth cue, restrained tilt-shift (one pass), gentle bloom only above the emissive threshold. No heavy DoF, no wide FOV.
- **Pixel sprite + 3D world**: sprites stay crisp (nearest filtering, feet pivot, alpha cutout). The 3D world is smooth, bevelled, baked-lit — never pixelated to match, never so noisy it competes with the sprite. Hero height 1.70 m; explore hero screen height 16–22 % (target 19 %), adjust with camera zoom (`vh`), never by rescaling the character.
- **Palette** (LOUNGE_CAR_SPEC §5): floor mahogany `#4a2a18`, runner burgundy `#5a1620`, velvet wine `#6b1d2a`, brass `#b88a3e`, wall damask `#1d3b38`, ceiling aged cream `#cbb48a`, warm emissive `#ffb15e` (main chandelier), `#ffbf70` (secondary). Outside: blue-teal snow `#486985`-family, dark sky `#162b3d`. Keep value contrast: sprite must read against floor and wall.
- **Light logic**: warm practical lights inside (chandeliers, sconces, pendants) are baked into the lightmap + emissive; only ≤3 realtime lights (moon directional, hero amber point, one event light). Cool ambient fill from windows. Shadows are grounded (baked AO + character shadow).
- **Material read**: brass = warm metal accent, never emissive; velvet = soft, rim highlight; wood = visible grain/gloss variation; glass = cool, faint false reflection. Wear and dust, not clean CG.
- **Silhouette first**: furniture reads as a clear block from the camera at 19 % hero scale; near-side (z > 1.35) objects ≤ 0.55 m so the cutaway never hides the hero.
- **Variety without lore**: combat cars reuse the kit but change plan, ≥3 unique props, light/accent colour (≤60 % prop-layout overlap). No invented magic/“folded car” explanation of space.
- Exterior is one `ExteriorSpec` for all cars; the interior and exterior are never shown frontally together.

## Anti-goals
Procedural primitive boxes presented as final art, flat unlit colour, saturated rainbow accents, photoreal PBR-noise that fights the sprite, mixed pixel densities, generic UI dashboard look (UI: dark glass + brass/amber trim, serif-leaning Korean display, readable at mobile landscape).

## How to judge
Compare **same-framing captures** (`?capture=F1..F8`, `?cam`, `?pitch`, `?proj`) before/after; check at 1080p and 844×390. Review order: producer → Claude Code technical → ChatGPT visual → user. Never self-approve; “boxes with textures” fail G1.
