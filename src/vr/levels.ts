/** How much of the town the headset draws: four levels, applied to the game while it runs and taken back at the end. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { device } from '../device';
import { light } from '../glass';
import { DETAIL } from '../nature';
import { plants, scope } from '../plants';
import type { Game } from './types';

interface Level {
  /** Metres to the end of the world; fog hides it. 0: the real one, with the hills. */
  sight: number;
  /** Metres within which tiles are drawn, and beyond which they are taken away. */
  near: number; drop: number;
  /** Leaves: the higher, the sooner trees become simple. Share of the far trees and houses: below 1 some are missing already before the fog hides them, for 3 % fewer triangles. */
  thrift: number; far: number;
  /** Metres of shadow, 0 for none, and the street lights: both cost in every pixel. The lamp of the bike is always there, for the tunnels. */
  shadow: number; lamps: boolean;
  rich: number; foveation: number;
  /** Metres of detailed ground, 0 for the usual, and by how much small parts of buildings vanish earlier. */
  soil: number; parts: number;
  /** Share of the people, and whether crows fly. */
  folk: number; crows: boolean;
}
const LEVELS: Level[] = [
  { sight: 450, near: 110, drop: 240, thrift: 3.2, far: 1, shadow: 0, lamps: false, rich: 0, foveation: 1, soil: 45, parts: 0.25, folk: 0.5, crows: false },
  { sight: 450, near: 200, drop: 310, thrift: 2.4, far: 1, shadow: 0, lamps: false, rich: 0, foveation: 1, soil: 130, parts: 0.5, folk: 1, crows: false },
  { sight: 0, near: 330, drop: 400, thrift: 1.4, far: 1, shadow: 130, lamps: true, rich: 1, foveation: 0.67, soil: 0, parts: 1, folk: 1, crows: true },
  { sight: 0, near: 450, drop: 540, thrift: 1.1, far: 1.6, shadow: 220, lamps: true, rich: 1, foveation: 0.33, soil: 0, parts: 1.3, folk: 1, crows: true },
];
export const MOST = LEVELS.length;
/** Whether a level, from 0, needs the shaders with shadows and street lights. */
export const rich = (level: number) => LEVELS[level].lamps;
/** Layers of three.js that nothing else uses, for the picture in `casters`. */
const LIGHTS = 30, CASTERS = 31;

/** The detailed fronts are a mesh for each house, 700 calls for a look over the old town. Here they become one for each square of 60 m, before anything reaches the graphics card. */
export function blocks(root: THREE.Object3D | undefined) {
  if (!root) return; const cells = new Map<string, THREE.Mesh[]>();
  for (const o of root.children) {
    const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material) || !m.castShadow || !m.geometry.getAttribute('position')?.array.length) continue;
    m.geometry.computeBoundingSphere(); const { x, z } = m.geometry.boundingSphere!.center, key = `${m.material.uuid},${Math.floor(x / 60)},${Math.floor(z / 60)}`; cells.set(key, [...cells.get(key) ?? [], m]);
  }
  for (const list of cells.values()) if (list.length > 1) { const g = mergeGeometries(list.map(m => m.geometry)); if (!g) continue; list[0].geometry = g; for (const first of list[0].children) (first as THREE.Mesh).geometry = g; for (const m of list.slice(1)) root.remove(m); }
}

export class Levels {
  private at = -1;
  /** The fog as the sky has it, and what a level changes, as it was before. */
  private fog = { density: 0, color: new THREE.Color() }; private before: { near: number; drop: number; thrift: number; rich: number } | null = null;
  private crowd = { cars: 1, people: 1 }; private wrapped = new WeakSet<THREE.Object3D>();
  /** The sets of shaders that are there: with shadows and street lights, and without. */
  readonly built = { rich: false, plain: false };
  private own: { shade: number; glow: THREE.Color[] };

  /** `head`: the camera around both eyes. */
  constructor(private game: Game, private head: THREE.PerspectiveCamera) { this.note(); this.own = { shade: game.sky.sun.shadow.intensity, glow: game.lamps.map(l => l.color.clone()) }; }

  /** The highest level that can be shown with the shaders that are there, from 0. A plainer one always can, see `lights`. */
  get limit() { return this.built.rich ? MOST - 1 : LEVELS.findIndex(l => l.lamps) - 1; }

  /** From 0; below that the game is as it always is. */
  get now() { return this.at; }
  /** Metres to the end of the world, 0 for the real one. */
  get sight() { return LEVELS[this.now]?.sight ?? 0; }
  private note() { const { fog } = this.game.sky; this.fog.density = fog.density; this.fog.color.copy(fog.color); }

  apply(level: number) {
    const l = LEVELS[level], { game } = this, { sky, renderer, bike } = game; this.at = level;
    this.before ??= { near: device.near, drop: device.far, thrift: plants.thrift.value, rich: light.rich.value };
    device.near = l.near; device.far = l.drop; plants.thrift.value = l.thrift; light.rich.value = l.rich; this.trees(Math.min(1, 1.4 / l.thrift)); this.lights(l.lamps); renderer.xr.setFoveation(l.foveation);
    sky['dome'].scale.setScalar(l.sight ? l.sight * 0.96 / 9000 : 1); this.haze();
    // Without shadows the unseen body of the rider is drawn for nothing.
    bike['trunk'].visible = l.shadow > 0; for (const o of game.folk) o.visible = l.crows;
    this.share(); this.trim();
  }

  /** Hour, mist or season changed: the sky has set its fog anew. */
  mood() { this.note(); if (this.now >= 0) this.haze(); }
  /** The thicker of the two fogs counts, or mist would not show where a level ends the world early. */
  private haze() {
    const { fog } = this.game.sky, own = this.sight ? 1.9 / this.sight : 0; fog.density = Math.max(this.fog.density, own);
    fog.color.copy(own > this.fog.density ? light.skyLow.value : this.fog.color);
  }

  /** Traffic and people as chosen, 0 to 1. */
  chosen(cars: number, people: number) { this.crowd = { cars, people }; if (this.now >= 0) this.share(); }
  private share() { const { cars, people } = this.crowd; this.game.life.share(cars, people * LEVELS[this.now].folk); }

  /** Everything as it was before the first level. */
  undo() {
    const { game, before } = this; if (!before) return; this.at = -1; this.before = null;
    game.sky.fog.density = this.fog.density; game.sky.fog.color.copy(this.fog.color); device.near = before.near; device.far = before.drop; plants.thrift.value = before.thrift; light.rich.value = before.rich; this.trees(1); this.lights(true);
    game.sky['dome'].scale.setScalar(1); game.bike['trunk'].visible = true; for (const o of game.folk) o.visible = true; game.life.share(1, 1); this.walls(true);
  }

  /** Whether shadows and street lights are counted among the lights, which decides about the shaders. */
  get counted() { return this.game.sky.sun.castShadow; }
  count(on: boolean) { this.game.sky.sun.castShadow = on; for (const l of this.game.lamps) l.visible = on; }
  /**
   * Shadows and street lights as a level or the page wants them, as far as there are shaders. While the plain set is missing they stay counted, but no shadow is drawn or seen, and the lamps are black:
   * main.ts sets how strongly they shine, not their colour.
   */
  lights(on: boolean) {
    const { built: { rich, plain }, own, game: { sky: { sun }, lamps, renderer } } = this, dark = !on && !plain; this.count(on ? rich : !plain);
    renderer.shadowMap.autoUpdate = !dark; sun.shadow.intensity = dark ? 0 : own.shade; lamps.forEach((l, i) => { if (dark) l.color.setScalar(0); else l.color.copy(own.glow[i]); });
  }
  /**
   * The shaders with which shadows are drawn: three.js makes them only while it draws. So one tiny triangle of every kind that casts a shadow is drawn into the shadow maps, under a picture of one pixel
   * that shows nothing. Twice: the shadows of a picture are drawn with the lights of the picture before, and so the first after a change of level takes other shaders than the rest.
   * Called with the lights counted. Where there are plain levels, right after something was compiled for one of those.
   */
  casters() {
    const { renderer, scene, sky: { sun: { shadow } } } = this.game, stage = new THREE.Group(), lights: THREE.Object3D[] = [], twins = new Map<string, THREE.Mesh>();
    scene.traverse(o => {
      if ((o as THREE.Light).isLight) lights.push(o); const m = o as THREE.Mesh, { isInstancedMesh, instanceColor } = o as THREE.InstancedMesh; if (!m.isMesh || !(m.castShadow || m.customDepthMaterial)) return;
      const { attributes, morphAttributes, groups } = m.geometry, kind = [m.customDepthMaterial?.uuid, [m.material].flat().map(a => a.uuid), !!isInstancedMesh, !!instanceColor, Object.keys(attributes), attributes.color?.itemSize, Object.entries(morphAttributes).map(([name, list]) => name + list.length)].join(); if (twins.has(kind)) return;
      // Attributes of the same names, but not the real ones: their arrays would be gone after this, see src/device.ts.
      const g = new THREE.BufferGeometry(), three = ({ array, itemSize, normalized }: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => new THREE.BufferAttribute(new (array.constructor as Float32ArrayConstructor)(3 * itemSize), itemSize, normalized);
      for (const [name, a] of Object.entries(attributes)) g.setAttribute(name, three(a)); for (const [name, list] of Object.entries(morphAttributes)) g.morphAttributes[name as 'position'] = list.map(three); g.morphTargetsRelative = m.geometry.morphTargetsRelative; for (const { materialIndex } of groups) g.addGroup(0, 3, materialIndex);
      const twin = isInstancedMesh ? new THREE.InstancedMesh(g, m.material, 1) : new THREE.Mesh(g, m.material); if (instanceColor) (twin as THREE.InstancedMesh).setColorAt(0, new THREE.Color());
      twin.castShadow = true; twin.frustumCulled = false; twin.customDepthMaterial = m.customDepthMaterial; twin.layers.set(CASTERS); twins.set(kind, twin); stage.add(twin);
      twin.onBeforeShadow = (_renderer, _object, _camera, _light, _geometry, material) => { material.needsUpdate = true; }; // many share one material, and three.js looks for the right shader only when it has changed
    });
    const small = new THREE.WebGLRenderTarget(1, 1), eye = new THREE.PerspectiveCamera(), before = renderer.getRenderTarget(); eye.layers.set(LIGHTS); for (const l of lights) l.layers.enable(LIGHTS); shadow.camera.layers.set(CASTERS); scene.add(stage);
    try { renderer.setRenderTarget(small); renderer.render(scene, eye); renderer.render(scene, eye); }
    finally {
      renderer.setRenderTarget(before); scene.remove(stage); shadow.camera.layers.set(0); for (const l of lights) l.layers.disable(LIGHTS);
      small.dispose(); for (const t of twins.values()) { t.geometry.dispose(); if (t instanceof THREE.InstancedMesh) t.dispose(); }
    }
  }
  /** The trees near by are chosen anew, and the others leave out exactly those. */
  private trees(share: number) { const { nature } = this.game; scope.share = share; for (const m of [nature['material'], nature['depth']]) m.uniforms.inner.value = DETAIL * share; nature['stale'] = true; }
  /** Walls are drawn twice elsewhere, first for their depth alone. The chip of the headset sorts that out by itself, and every corner counts twice here because of the two eyes. */
  private walls(depth: boolean) { this.game.buildings.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (o.renderOrder === -1 && m?.colorWrite === false) o.visible = depth; }); }

  /** For what came with new tiles, about once a second. */
  trim() {
    this.walls(false); const { life, ground } = this.game;
    // Some objects note where the camera is while they are drawn, to choose their detail. They get the head and what both eyes see, not the last eye.
    for (const root of [life.group, ground.far.group]) root.traverse(o => {
      if (!Object.hasOwn(o, 'onBeforeRender') || this.wrapped.has(o)) return; this.wrapped.add(o); const own = o.onBeforeRender;
      o.onBeforeRender = (r, s, c, ...rest) => own.call(o, r, s, this.now >= 0 && (c as THREE.PerspectiveCamera).viewport ? this.head : c, ...rest);
    });
  }

  /** Before every picture: what the game has just set for its own way of drawing. */
  frame({ x, z }: THREE.Vector3) {
    const l = LEVELS[this.now], { ground, sky, renderer } = this.game; ground.far['covered'].full.value *= l.far; if (l.shadow) sky.sun.shadow.camera.far = l.shadow;
    if (l.soil) for (const q of ground['squares'].values()) if (!q.all?.visible) for (const c of q.patches) if (c.near.visible && Math.hypot(c.x - x, c.z - z) > l.soil) { c.near.visible = false; c.far.visible = true; }
    (renderer.xr.getCamera() as unknown as THREE.PerspectiveCamera).zoom = l.parts; // an LOD divides the distance by it
  }
}
