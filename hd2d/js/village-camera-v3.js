/* Round 3 prototype: low, close exploration framing.
 * Pure function: existing profiles, manual pitch, maps and gameplay stay intact.
 * Values are proposed art-direction targets, not measurements of a reference game.
 */
export function villageExploreFrame(place, zone, userZoom, land) {
  if (place.profileId !== 'town' || place.manualPitch || zone.cinematic) return null;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pitch = clamp(27 + (zone.pitchOffset || 0) * 0.40, 21, 29);
  const fov = 32 + (zone.fovOffset || 0) * 0.25;
  // The engine's zoom value is a distance multiplier (higher = farther).
  // Retain the existing setting and gestures, but use a closer town baseline.
  const zoom = userZoom * (land ? 0.65 : 0.76) *
    (1 + ((zone.zoomMul ?? 1) - 1) * 0.30);
  return {
    pitch, fov, zoom,
    lookY: clamp((zone.lookY || 0) * 0.35, -0.10, 0.55),
    focusWeight: (zone.focusWeight || 0) * 0.30,
    leadScale: 0.70,
  };
}
