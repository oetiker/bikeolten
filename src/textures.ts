import * as THREE from 'three';
import { device, once } from './device';
import type { Fetcher } from './tiles';

/** Uniforms with the surface textures; made by tools/build_textures.py, which also says what the channels hold. */
export const textures = { cobbleColor: { value: new THREE.Texture() }, cobbleMap: { value: new THREE.Texture() }, tileMap: { value: new THREE.Texture() }, plasterMap: { value: new THREE.Texture() }, asphaltMap: { value: new THREE.Texture() } };

export async function loadTextures(fetcher: Fetcher) {
  const files: Record<keyof typeof textures, string> = { cobbleColor: 'cobble-color.jpg', cobbleMap: 'cobble.jpg', tileMap: 'tiles.jpg', plasterMap: 'plaster.jpg', asphaltMap: 'asphalt.jpg' };
  await Promise.all(Object.entries(files).map(async ([name, file]) => {
    const r = await fetch(import.meta.env.BASE_URL + 'textures/' + file);
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    // Unpacked beside the page and already upside down; an <img> would be unpacked while the first picture waits.
    const options: ImageBitmapOptions = { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
    if (device.paint < 1) Object.assign(options, { resizeWidth: (name.startsWith('cobble') ? 2048 : 1024) * device.paint, resizeHeight: 1024 * device.paint, resizeQuality: 'high' });
    const blob = await r.blob(), here = () => createImageBitmap(blob, options), t = once(new THREE.Texture(await (device.paint < 1 ? fetcher.smaller(blob, options).catch(here) : here())));
    t.flipY = false; t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = name === 'cobbleColor' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    textures[name as keyof typeof textures].value = t;
  }));
}
