import { GLB_FALLBACK_COLORS } from "./constants";

const FALLBACK_SCULPTURE_TOKENS = {
  GROUP_CLASS: "cv-glb-fallback clickable",
  GROUP_POSITION: "0 0.1 0",
  SPHERE_RADIUS: "0.25",
  SPHERE_POSITION: "0 0.25 0",
  CONE_RADIUS_BOTTOM: "0.28",
  CONE_RADIUS_TOP: "0.1",
  CONE_HEIGHT: "0.4",
  CONE_POSITION: "0 -0.05 0",
  RING_RADIUS_INNER: "0.28",
  RING_RADIUS_OUTER: "0.34",
  RING_POSITION: "0 0.1 0",
  RING_ROTATION: "90 0 0",
  LAMBERT_MATERIAL: "shader: lambert",
  LAMBERT_DOUBLE_MATERIAL: "shader: lambert; side: double",
} as const;

/**
 * Appends lit Lambert geometric fallback sculpture meshes (`<a-sphere>`,
 * `<a-cone>`, `<a-ring>`) directly onto an existing entity host.
 */
export function appendFallbackSculptureParts(parent: HTMLElement): void {
  const sphere = document.createElement("a-sphere");
  sphere.setAttribute("radius", FALLBACK_SCULPTURE_TOKENS.SPHERE_RADIUS);
  sphere.setAttribute("position", FALLBACK_SCULPTURE_TOKENS.SPHERE_POSITION);
  sphere.setAttribute("color", GLB_FALLBACK_COLORS.PRIMARY);
  sphere.setAttribute("material", FALLBACK_SCULPTURE_TOKENS.LAMBERT_MATERIAL);

  const cone = document.createElement("a-cone");
  cone.setAttribute(
    "radius-bottom",
    FALLBACK_SCULPTURE_TOKENS.CONE_RADIUS_BOTTOM,
  );
  cone.setAttribute("radius-top", FALLBACK_SCULPTURE_TOKENS.CONE_RADIUS_TOP);
  cone.setAttribute("height", FALLBACK_SCULPTURE_TOKENS.CONE_HEIGHT);
  cone.setAttribute("position", FALLBACK_SCULPTURE_TOKENS.CONE_POSITION);
  cone.setAttribute("color", GLB_FALLBACK_COLORS.SECONDARY);
  cone.setAttribute("material", FALLBACK_SCULPTURE_TOKENS.LAMBERT_MATERIAL);

  const ring = document.createElement("a-ring");
  ring.setAttribute("radius-inner", FALLBACK_SCULPTURE_TOKENS.RING_RADIUS_INNER);
  ring.setAttribute("radius-outer", FALLBACK_SCULPTURE_TOKENS.RING_RADIUS_OUTER);
  ring.setAttribute("position", FALLBACK_SCULPTURE_TOKENS.RING_POSITION);
  ring.setAttribute("rotation", FALLBACK_SCULPTURE_TOKENS.RING_ROTATION);
  ring.setAttribute("color", GLB_FALLBACK_COLORS.RING);
  ring.setAttribute(
    "material",
    FALLBACK_SCULPTURE_TOKENS.LAMBERT_DOUBLE_MATERIAL,
  );

  parent.append(sphere, cone, ring);
}

/**
 * Creates a standalone fallback sculpture `<a-entity>` wrapper used when a GLB
 * asset URL is missing or fails to load.
 */
export function createFallbackSculptureEntity(): HTMLElement {
  const group = document.createElement("a-entity");
  group.setAttribute("class", FALLBACK_SCULPTURE_TOKENS.GROUP_CLASS);
  group.setAttribute("position", FALLBACK_SCULPTURE_TOKENS.GROUP_POSITION);
  appendFallbackSculptureParts(group);
  return group;
}
