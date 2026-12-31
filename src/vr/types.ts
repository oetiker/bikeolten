/** What the game and its headset mode know of each other. Only types: the normal game loads nothing of it. */
import type * as THREE from 'three';
import type { Bike, Controls } from '../bike';
import type { Ground } from '../ground';
import type { Life } from '../life';
import type { View } from '../map';
import type { Nature } from '../nature';
import type { Hour, Sky } from '../sky';

/** The headset mode as main.ts calls it. */
export interface Mode {
  /** The headset draws. */
  on: boolean;
  /** The game waits, as it does under an open dialog. */
  readonly paused: boolean;
  /** First thing in every picture, also while the game waits: `controls` is not asked then. */
  poll(dt: number): void;
  /** Adds the controllers to keyboard and thumbs. */
  controls(c: Controls): Controls;
  /** After the camera of the game has its place. */
  head(camera: THREE.PerspectiveCamera, dt: number): void;
  /** In place of the picture on the page, while `on`. */
  draw(camera: THREE.PerspectiveCamera): void;
  /** After every picture, with the real time since the one before. True: the game leaves its own quality as it is. */
  tick(real: number): boolean;
  /** Before the first shaders: chooses which ones the page and the start of the headset need. */
  dress?(): Promise<void>;
  /** Before the first picture. */
  prepare(camera: THREE.PerspectiveCamera): Promise<void>;
  /** The game is ready: from now on somebody may start the headset, if `prepare` has found that it can. Before that half of the scene is hidden. */
  offer?(riding: boolean): void;
  /** Hour, mist, season or snow changed; the sky is set already. */
  mood(): void;
}

/** What the keys T, N and X change, without their notes. */
export interface Switches { hour: Hour; mist: boolean; muted: boolean }

/** The large map of the page, for whoever draws it elsewhere. */
export interface Chart {
  /** The corners of the town, in metres. */
  box: [minX: number, minZ: number, maxX: number, maxZ: number];
  /** As on the page, without its scale bar and cross. */
  draw(g: CanvasRenderingContext2D, v: View): void;
  /** Fetches the picture of the whole area; `hide` throws it away. `done` is called when it arrives later, not if it is there already and not if it is missing: draw once right after `show`. */
  show(done: () => void): void;
  hide(): void;
  /** The player goes to the street nearest to this place. */
  jump(x: number, z: number): void;
}

/** What the game hands over. */
export interface Game {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; bike: Bike; sky: Sky; ground: Ground; nature: Nature; life: Life;
  lamps: THREE.Light[]; snow: THREE.Group; buildings: THREE.Group; fronts: THREE.Object3D | undefined;
  /** Gardens, and the crows: the first to be left out when the headset cannot keep up. */
  extras: THREE.Object3D[]; folk: THREE.Object3D[];
  /** Ends the opening flight and goes to the saddle. Returns how to go back to the view from before. */
  start(): () => void;
  switches: Switches;
  /** Back to the street, as with the key R. */
  road(): void;
  bell(): void;
  /** The noise of riding falls silent, for a pause in which no picture is drawn. */
  quiet(): void;
  /** Name of the street where the player is. */
  street(): string;
  firs(): [found: number, all: number];
  /** Hears the notes of the page as well; null: no more. A note without words and with 0 seconds: the last one is over before its time. */
  notes(f: ((title: string, text: string, seconds: number) => void) | null): void;
  map: Chart;
}
