import * as THREE from 'three';
import { Sound } from './audio';
import { Badi } from './badi';
import { lightHall } from './stadthalle-grounds';
import { SchoolGrounds } from './kleinholz';
import { paintGrounds } from './kleinholz-plan';
import { SchoolYard } from './hpsz-yard';
import { paintSchoolYard } from './hpsz-yard-plan';
import { paintYard } from './zementi-plan';
import { lightStation } from './jetpack-station';
import { Bike } from './bike';
import { preparing } from './bike-parts';
import { modelling } from './cars';
import { Character } from './character';
import { Contact } from './contact';
import { Cover } from './cover';
import { Crows } from './crows';
import { forming } from './cyclist-shape';
import { device, fault, finish, glasses, mark, restart, showInfo, step, vr, vrNew } from './device';
import { Eyes } from './eyes';
import type { Show, Stage } from './finale';
import { FineParts } from './fine';
import { Buildings } from './buildings';
import { BusStops } from './bus-stops';
import { newVolumes } from './new-house-plan';
import { clearShelters } from './bus-stops-plan';
import { Gardens } from './gardens';
import { paintGardens } from './gardens-plan';
import { golden, win } from './gold';
import { Ground } from './ground';
import { estimate, lost, panel, told, type Groups } from './info';
import { Input, press, touching } from './input';
import { Jetpack } from './jetpack-flight';
import { SQUARE } from './jetpack-station';
import { Kerbs } from './kerbs';
import { model, piece, tube } from './kit';
import { Laendiweg, lights } from './laendiweg';
import { painting } from './leaves';
import { hammer } from './hammer-look';
import { lowRoof } from './church-roofs';
import { Landmarks } from './landmarks';
import type { Rocket } from './rocket';
import { Riverfront } from './riverfront';
import { Riverside } from './riverside';
import { Riverbend } from './riverbend';
import { Riversouth } from './riversouth';
import { Life } from './life';
import { light } from './glass';
import { Nature } from './nature';
import { Streets } from './net';
import { Parking } from './parking';
import { growing, plants } from './plants';
import { Post } from './post';
import { note } from './roofs';
import { SEASONS, current, onSeason, setSeason, type Season } from './season';
import { HOURS, Sky, type Hour } from './sky';
import { breath, counted, inSlices } from './slices';
import { Snow, less } from './snow';
import { mastLights } from './portals';
import { Stands } from './stands';
import { Street } from './street';
import { graining } from './surface';
import { loadTextures } from './textures';
import { TILE } from './tile';
import { Fetcher, Tiles, loadWorld, patient } from './tiles';
import { TownSigns } from './town-signs';
import { Toulouse } from './toulouse';
import { TrimbachStation, clearHut, stationLights } from './trimbach-station';
import { Tunnels } from './tunnels';
import { matter } from './matter';
import { Opening } from './opening';
import { reached, rising, type Step } from './progress';
import { Ui, foundBefore } from './ui';
import { Door } from './door';
import type { Game, Mode, Switches } from './vr/types';
import { Walker } from './walker';
import { compiled, warming } from './warm';
import { Ways } from './ways';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** In how many pieces the parts of the start come, about; only for what is shown of it (src/progress.ts). */
const PIECES = { layers: 480, fronts: 3520, shaders: 80, picture: 180, tiles: 12 };
const START = { x: 95, z: -212 }; // station end of the Bahnhofbrücke, facing the town

/** The first page, for `main` and for what is said when it fails. */
let cover: Cover | undefined, mute = () => {};

async function main() {
  // First of all, so that whoever presses while the game still loads is heard: a sound may begin only then.
  const sound = new Sound(); let arrived = false; mute = () => sound.stop(); const page = cover = new Cover(() => { if (arrived) begin(); else sound.start(); });
  const canvas = $<HTMLCanvasElement>('view'), params = new URLSearchParams(location.search), door = vrNew ? new Door(params.has('vr')) : null;
  const bar = $('bar').firstElementChild as HTMLElement;
  // Development: another world, for example ?world=dev/whole/world.
  const other = import.meta.env.DEV ? params.get('world') : null, root = other && !other.includes(':') ? `/${other.replace(/^\/+|\/+$/g, '')}/` : import.meta.env.BASE_URL + 'world/';
  // How far the start is: the bar and the town on the table show the same. Behind the table nobody sees the bar, and each of its thousands of steps would be a new layout of the page.
  let opening: Opening | null = null; const rise = rising(share => { if (!document.body.classList.contains('table')) bar.style.width = share * 100 + '%'; opening?.progress(share); }), reach = (step: Step, share = 0) => rise(reached(step, share));
  // The graphics card wakes up while the files are on their way.
  told(); step('files');
  const first = { x: Number(params.get('x') ?? START.x), z: Number(params.get('z') ?? START.z) };
  // The houses come before the town, because they are seen first; later the same file fills the distance.
  const fetcher = new Fetcher(root), far = patient(() => fetcher.far()), loading = loadWorld(fetcher, s => reach('files', s), first);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: device.direct, depth: device.direct, powerPreference: 'high-performance' });
  // Here and not further down: the picture can be lost in every break of the start, and then somebody asks for them.
  let memory: Groups = [], dead = false, playing = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; renderer.setAnimationLoop(null); if (!playing) sound.stop(); fault('webglcontextlost ' + ((e as WebGLContextEvent).statusMessage ?? '')); finish('lost'); lost(level => restart(level, playing ? { x: me.position.x, z: me.position.z, h: me.heading } : undefined)); });
  renderer.debug.onShaderError = (gl, program, v, f) => fault('shader ' + (gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(program) || '').slice(0, 300));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.15, 12000);
  let ratio = Math.min(devicePixelRatio, device.ratio);
  const post = new Post(renderer);
  const size = () => { if (renderer.xr.isPresenting) return; renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); post.resize(); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); opening?.resized(); };
  addEventListener('resize', size); size();
  opening = new Opening(renderer, post, root, first, far, () => page.offer()); const table = opening;
  const world = await loading;
  // The surfaces, a quarter of all bytes, are not needed before the shaders: until the town is here they would only take the line from it. Now they come while it is built.
  const surfaces = loadTextures(fetcher); surfaces.catch(() => {}); // told below, where they are waited for
  step('layers'); reach('layers'); table.marks(world, foundBefore());

  // The parts of the town, one after the other; at every `yield` the page may answer. A part that takes long by itself comes in as a generator, with `yield*`.
  // What can happen in between: the window changes its size, the picture is lost, files arrive, keys are pressed, for which nobody waits yet. `tiles.update` must not run before the fronts stand: they take their signs out of the tiles.
  function* build() {
    const sky = new Sky(scene, renderer); yield; sky.rehearse(); yield; const ground = new Ground(world, renderer); yield; const buildings = new Buildings(world); yield; const street = new Street(world); yield; const kerbs = new Kerbs(world); yield; const busStops = new BusStops(world, street.lampGlow); yield; yield* graining(); const tunnels = new Tunnels(world); yield;
    yield* painting(); yield* growing(); const nature = new Nature(world); yield; const gardens = new Gardens(world); yield;
    yield* modelling(); yield* forming(); const streets = new Streets(world); yield; const ways = new Ways(streets); yield; const life = new Life(world, streets, ways); yield;
    const parking = new Parking(world); yield; const crows = new Crows(world, nature.group); yield; yield* preparing(); const bike = new Bike(world); yield;
    const snow = new Snow(world); yield; const townSigns = new TownSigns(world); yield; const ui = new Ui(world, root); yield; const input = new Input(canvas); yield;
    const walker = new Walker(world, bike); yield; const stands = new Stands(world); yield; const jet = new Jetpack(world, walker); yield; const me = new Character(world, bike, walker, stands, jet); scene.add(jet.effects, walker.group, stands.group, me.left); yield;
    const trimbach = new TrimbachStation(world, street.lampGlow); scene.add(trimbach.group); yield;
    const school = new SchoolGrounds(); scene.add(school.group); const hpszYard = new SchoolYard(world); scene.add(hpszYard.group); yield;
    const tiles = new Tiles(world, fetcher, [crows.layer, ground, school, hpszYard, buildings, street, parking, kerbs, nature, gardens, busStops, trimbach, ground.far, townSigns], [t => life.layer.attach(t), t => street.arrive(t)]);
    tiles.onLoad = t => buildings.known(t); tiles.onPictures = t => { clearHut(t); clearShelters(t); paintYard(t); paintGrounds(t); paintSchoolYard(t); paintGardens(t); newVolumes(t, world.data.base); note(t); };
    scene.add(ground.group, kerbs.group, buildings.group, street.group, tunnels.group, nature.group, gardens.group, busStops.group, life.group, parking.group, crows.group, bike.group, snow.group, townSigns.group); yield;
    for (const part of [() => new Landmarks(world).group, () => new Riverside(world).group, () => new Riverfront(world, world.loaded).group, () => new Riversouth().group, () => new Riverbend().group, () => new Laendiweg(world, street.lampGlow).group, () => new Toulouse(world).group, () => hammer(world)]) { scene.add(part()); yield; }
    lightHall(street.lampGlow); lightStation(street.lampGlow); yield;
    const badi = new Badi(street.lampGlow); badi.walls((x, z) => world.blocked(x, z)); scene.add(badi.group); yield;
    if (device.fronts) { step('fronts'); yield* counted(buildings.facades([...world.loaded]), PIECES.fronts, s => reach('fronts', s)); } else buildings.plain([...world.loaded]);
    yield;
    return { sky, ground, buildings, street, kerbs, tunnels, nature, gardens, life, parking, crows, bike, snow, ui, input, walker, stands, jet, me, trimbach, school, tiles, badi };
  }
  const { sky, ground, buildings, street, kerbs, tunnels, nature, gardens, life, parking, crows, bike, snow, ui, input, walker, stands, jet, me, trimbach, school, tiles, badi } = await inSlices(counted(build(), PIECES.layers, s => reach('layers', s)));

  // The hills and the town beyond the tiles; nobody waits for them.
  if (world.array('backHeight')) ground.far.surround(); else void patient(() => fetcher.hills()).then(f => { world.hills(f); ground.far.surround(); });
  void far.then(f => ground.far.fill(f));

  // Golden firs: the three firs are Olten's coat of arms.
  const gold = less(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.25, emissive: 0xb87400, emissiveIntensity: 0.55 }));
  const tree = model(piece(tube(0.09, 0.12, 0.5), 0xffc93c, 0, 0.25), ...[[0.75, 0.9, 0.85], [0.58, 0.8, 1.35], [0.4, 0.75, 1.85]].map(([r, h, y]) => piece(new THREE.ConeGeometry(r, h, 10), 0xffc93c, 0, y)));
  // Laid over what lies behind, not added to it: before a bright sky the sum was a pure white mast. It fades towards its top. Only its outside is drawn, so a camera within it sees nothing of it.
  const beam = new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.85, vertexColors: true, depthWrite: false }), shaft = new THREE.CylinderGeometry(0.5, 0.9, 40, 12, 4, true).translate(0, 20, 0);
  shaft.setAttribute('color', new THREE.Float32BufferAttribute(Array.from(shaft.getAttribute('position').array).flatMap((y, i) => i % 3 === 1 ? [1, 1, 1, 1 - y / 40] : []), 4));
  const finds = world.data.finds.map(f => {
    const g = new THREE.Group(); g.position.set(f[2], f[3], f[4]);
    g.add(new THREE.Mesh(tree, gold), new THREE.Mesh(shaft, beam));
    scene.add(g); return { f, g };
  });

  const eyes = new Eyes(), contact = new Contact(), soles = new Contact(true); scene.add(contact.mesh, soles.mesh);
  let hour: Hour = 'Morgen', mist = false, firstPerson = false, bumped = 0, edge = 0, flight = 0;
  const lamps = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffc57a, 0, 26, 1.6); scene.add(l); return l; });
  let headlamp = 0; tunnels.density = () => sky.fog.density;
  let headset: Mode | null = null; // only with ?vr
  const mood = () => {
    sky.set(hour, mist);
    const dark = headlamp = Math.max(sky.night > 0.3 ? 1 : 0, mist ? 0.6 : 0);
    crows.time(hour); street.lampGlow.emissiveIntensity = dark * 4; life.trainWindows.emissiveIntensity = dark;
    bike.light.intensity = me.riding ? dark * 60 : 0; lamps.forEach(l => { l.intensity = (hour === 'Nacht' ? 1 : hour === 'Abend' ? 0.4 : 0) * 45; });
    document.querySelector('[data-do=hour]')!.textContent = { Morgen: '🌅', Tag: '☀️', Abend: '🌇', Nacht: '🌙' }[hour];
    headset?.mood();
  };
  mood();
  const dress = (season: Season, snow: boolean) => {
    for (const b of document.querySelectorAll('[data-do=season]')) (b.querySelector('i') ?? b).textContent = { spring: '🌷', summer: '🌳', autumn: '🍂', winter: '🧣' }[season];
    for (const b of document.querySelectorAll('[data-do=snow]')) b.setAttribute('aria-pressed', String(snow));
  };
  dress(current().season, current().snow); onSeason(dress); onSeason(mood);

  // Quality: 2 everything, 1 without ambient occlusion and with coarser shadows, 0 also without rooms behind the windows.
  const quality = (level: number) => {
    post.level = level; light.rich.value = level ? 1 : 0; plants.thrift.value = [1.9, 1.4, 1][level];
    sky.shadows(Math.min(device.shadow, level === 2 ? 2048 : 1024));
  };
  quality(device.level);

  let snap = true, away = false;
  const place = (x: number, z: number, y?: number) => { const r = world.nearestRoad(x, z, y); me.place(r.x, r.y, r.z, r.heading); snap = true; };
  const put = (x: number, z: number, y?: number, note?: () => void) => {
    if (away) return; if (jet.auto) { ui.toast('Der Jetpack steuert', 'Gleich kannst du wieder selber bestimmen.', 2.5); return; }
    if (tiles.around(x, z) || (world.ready(x, z) && Math.hypot(x - me.position.x, z - me.position.z) < 200)) { place(x, z, y); note?.(); return; }
    // A jump to a part of the town that has to be fetched first: the picture fades until it is there.
    away = true; document.body.classList.add('away'); ui.toast('Die Gegend wird nachgeladen', 'Einen Moment, bitte.', 8);
    void tiles.visit(x, z).then(there => { if (there) { place(x, z, y); ui.hush(); note?.(); } else ui.toast('Dieser Ort lädt nicht', 'Bitte später nochmals versuchen.', 4); }).finally(() => { away = false; document.body.classList.remove('away'); });
  };
  step('tiles'); { const show = setInterval(() => reach('tiles', tiles.count / PIECES.tiles), 200); await tiles.visit(first.x, first.z, 60, true); clearInterval(show); }
  if (!tiles.around(first.x, first.z)) await tiles.visit(first.x, first.z, 30);
  place(first.x, first.z);
  if (!params.has('x')) { const toBridge = Math.atan2(-60 - me.position.x, -230 - me.position.z); if (Math.cos(toBridge - me.heading) < 0) me.heading += Math.PI; }
  if (params.has('h')) me.heading = Number(params.get('h'));

  // All golden firs found, or those of the first round (src/finale.ts).
  let show: Show | null = null;
  const stage: Stage = { scene, camera, renderer, world, sky, sound, bike, target: () => post.target, glows: [street.lampGlow, life.trainWindows], lamps, hour: to => { if (to) { hour = to; mood(); } return hour; } };
  const party = (big: boolean) => { if (big) win(); void import('./finale').then(m => { show?.end(); show = new m.Show(stage, big); }).catch(() => { if (big) matter.gold.value = 1; }); };
  // The third bounce in a row leads to space (src/rocket.ts), fetched at the first one.
  let rocket: Rocket | null = null, asked = false;
  const land = () => { rocket = null; asked = away = false; snap = true; document.body.classList.remove('rocket'); quiet(); step('ride'); };
  const thrown = (row: number) => {
    if (row < 1 || jet.worn || matchMedia('(prefers-reduced-motion: reduce)').matches) return false; // below 1: just back from a flight
    if (!asked) { asked = true; void import('./rocket').then(m => m.Rocket.make(renderer)).then(r => { rocket = r; }, () => { asked = false; }); }
    if (!rocket || rocket.on || row % 3 || show || flight > 0) return false;
    away = true; ui.hush(); document.body.classList.add('rocket'); step('rocket');
    rocket.start({ body: me.body, show: on => { if (me.riding) bike.show(on); else walker.group.visible = on; }, eyes: firstPerson, hour, fog: sky.fog, land }, camera); return true;
  };
  if (!vr) bike.spring.thrown = walker.spring.thrown = thrown;

  const actions: Record<string, () => void> = {
    bell: () => { if (!me.riding) return; sound.bell(); bike.ring(); life.ring(bike.position); crows.bell(bike.position); },
    hour: () => { hour = HOURS[(HOURS.indexOf(hour) + 1) % HOURS.length]; mood(); ui.toast(hour, { Morgen: 'Die Stadt erwacht.', Tag: 'Bestes Velowetter.', Abend: 'Goldenes Licht über der Aare.', Nacht: 'Licht an!' }[hour], 1.8); },
    // Snow melts when the winter ends; it can be called back in every season.
    season: () => { const was = current(), next = SEASONS[(SEASONS.indexOf(was.season) + 1) % 4], melts = was.snow && was.season === 'winter'; setSeason(next, was.snow && !melts); const [name, text] = { spring: ['Frühling', melts ? 'Der Schnee ist weg, die Bäume treiben aus.' : 'Die Bäume treiben aus, manche blühen schon.'], summer: ['Sommer', 'Alles grün, und die Badi ist offen.'], autumn: ['Herbst', 'Die Blätter werden bunt und fallen.'], winter: ['Winter', 'Kahle Bäume, freie Sicht auf die Altstadt.'] }[next]; ui.toast(name, text, 2.5); },
    snow: () => { const { season, snow } = current(); setSeason(season, !snow); ui.toast(snow ? 'Schnee weg' : 'Schnee', snow ? 'Es taut in Olten.' : { spring: 'Der Winter kommt nochmals zurück.', summer: 'Im Sommer? In diesem Olten geht das.', autumn: 'Dieses Jahr kommt er früh.', winter: 'Olten ist weiss. Fahr vorsichtig!' }[season], 2.5); },
    mist: () => { mist = !mist; mood(); ui.toast(mist ? 'Oltner Nebel' : 'Nebel weg', mist ? 'Jetzt fühlt es sich richtig nach Olten an.' : 'Der Jura ist wieder da.', 2.5); },
    view: () => { firstPerson = !firstPerson; me.firstPerson(firstPerson); eyes.leave(bike); snap = true; },
    act: () => me.act(),
    help: () => ui.openHelp(),
    map: () => map(), road: () => put(me.position.x, me.position.z, me.position.y),
    bare: () => { document.body.classList.toggle('bare'); }, sound: () => { sound.muted = !sound.muted; ui.toast(sound.muted ? 'Ton aus' : 'Ton ein', '', 1.2); },
  };
  /** A click on the large map, of the page or of the headset. */
  const jump = (x: number, z: number) => { const r = world.nearestRoad(x, z, undefined, true); put(r.x, r.z, undefined, world.border.room(x, z) < 0 ? () => ui.toast('Hier ist die Gemeindegrenze', 'Du stehst auf dem nächsten Weg innerhalb der Grenze.', 4) : undefined); };
  const map = () => ui.openMap(me.position, jump);
  // In the headset (the new mode, not the trial) nobody walks yet, and a dialog would stay unseen: keys and buttons for that wait until it is off.
  const act = (name: string) => { if (rocket?.on) return; if (!(vrNew && headset?.on && /act|road|map|help|view/.test(name))) actions[name](); };
  for (const b of document.querySelectorAll<HTMLElement>('[data-do]')) press(b, () => { ui.menu('stay' in b.dataset); if (b.id === 'free') b.hidden = true; act(b.dataset.do!); b.blur(); });
  press($('mini'), () => act('map')); press($('count'), () => act('help'));
  input.onTouch = () => { if (playing) sound.start(); }; // a call may have silenced it
  $('again').onclick = () => { ui.reset(); $<HTMLDialogElement>('help').close(); };
  input.onKey = code => {
    if (!playing) return; // Enter and the space bar: src/cover.ts
    const name = ({ KeyB: 'bell', KeyT: 'hour', KeyJ: 'season', KeyF: 'snow', KeyN: 'mist', KeyV: 'view', Escape: 'help', KeyM: 'map', KeyR: 'road', KeyE: 'act', KeyH: 'bare', KeyX: 'sound' } as Record<string, string>)[code]; if (name) act(name);
    // Development: a link to exactly this spot, to point out faults.
    if (import.meta.env.DEV && code === 'KeyI') { const link = `${location.origin}/?x=${me.position.x.toFixed(1)}&z=${me.position.z.toFixed(1)}&h=${me.heading.toFixed(2)}`; void navigator.clipboard?.writeText(link).catch(() => {}); ui.toast('Ort kopiert', link, 8); }
  };
  const begin = () => {
    if (playing || dead) return; // no ride on a lost picture, however the dialog about it was closed
    playing = true; step('ride'); page.over(); input.begin(); sound.start(); canvas.focus(); flight = 1;
    const outer = ui.open(true);
    if (!ui.open() && !golden()) { win(); matter.gold.value = 1; ui.toast('Alle goldenen Tannen gefunden', 'Dafür ist dein Velo jetzt golden, für immer.', 7); }
    else if (outer && !ui.open(false) && outer === world.data.finds.filter(f => f[5]).length) ui.toast('Stadtrunde komplett', `Neu gibt es die grosse Runde: ${outer} goldene Tannen in Trimbach, auf den Hügeln und der Aare entlang.`, 8);
    else ui.toast('Gute Fahrt!', touching() ? 'Der linke Daumen macht alles: nach vorne fahren, zur Seite lenken, nach hinten bremsen. Im Stand kannst du absteigen. Alles Weitere unter ☰.' : 'W treten, A und D lenken, Leertaste hüpfen, E absteigen.', 5);
  };
  // Glasses at this computer: the same place again, made for them.
  void glasses().then(yes => { if (!yes) return; const a = document.createElement('a'), to = new URL(location.href); to.searchParams.delete('flat'); to.searchParams.set('vr', ''); a.id = 'glasses'; a.href = to.href; a.textContent = 'Mit 3D-Brille fahren'; $('go').after(a); });

  me.onChange = state => {
    ui.state(state); bike.light.intensity = state === 'ride' ? headlamp * 60 : 0; eyes.leave(bike); if (!jet.worn) { bumped = 1; sound.bump(1.2); }
    if (state === 'walk' && !explained && !jet.worn && !bike.airborne) { explained = true; ui.toast('Zu Fuss', touching() ? 'Dein Velo bleibt hier stehen. Auch in den Veloständern der Stadt kannst du eines nehmen.' : 'Dein Velo bleibt hier stehen. E nimmt es wieder, auch eines aus den Veloständern der Stadt.', 5); }
  };
  jet.onTell = what => {
    if (what === 'taken') ui.toast('Jetpack', touching() ? (told5 ? '5 Minuten, los!' : 'Der rechte Daumen hebt ab, steigt und sinkt. Der linke fliegt vorwärts, lenkt und bremst. In 5 Minuten fliegt er von selber heim.') : told5 ? '5 Minuten, los!' : 'Leertaste halten: abheben und steigen. W vorwärts, Umschalt schneller, A und D lenken, S bremsen und sinken. In 5 Minuten fliegt er von selber heim, mit E schon früher.', told5 ? 2 : 9), told5 = true;
    else if (what === 'home') ui.toast('Es geht heim', 'Der Jetpack fliegt zum Zementi-Schulhaus. Schau dich um!', 4);
    else if (what === 'late') ui.toast('Die 5 Minuten sind um', 'Der Jetpack fliegt dich zum Zementi-Schulhaus zurück.', 4.5);
    else if (what === 'free') ui.toast('Gelandet', 'Der Jetpack wird aufgetankt und ist gleich wieder bereit.', 3);
    else if (what === 'beep') sound.beep();
    else { document.body.classList.toggle('away', what === 'fade'); if (what === 'clear') snap = true; }
  }; let told5 = false;
  jet.onEvent = (e, strength) => {
    if (e === 'crash') sound.bump(strength); else if (e === 'land') sound.step(3 + strength); else if (edge > 0) return;
    else if (e === 'wait') { edge = 5; ui.toast('Die Gegend wird nachgeladen', 'Gleich geht es weiter.', 2.5); }
    else if (e === 'edge') { edge = 5; ui.toast('Hier ist die Gemeindegrenze', 'Weiter darf der Jetpack nicht.', 3.5); }
  };
  me.onLaden = () => ui.toast('Zuerst den Jetpack zurückgeben', 'Mit ihm auf dem Rücken kannst du kein Velo nehmen. Er gehört zum Zementi-Schulhaus.', 5);
  me.onRefuse = () => ui.toast('Hier ist kein Platz', 'Bitte ein paar Schritte weiter.', 1.8);
  let bounced = false; const spring = (strength: number) => { sound.spring(strength); if (!bounced) { bounced = true; ui.toast('Trampolin!', 'Halte Hüpfen gedrückt, dann geht es immer höher. Bremsen hält dich an.', 5); } };
  walker.onStep = v => sound.step(v); let explained = false;
  walker.onEvent = (e, strength) => {
    if (e === 'land') sound.step(3 + strength); else if (e === 'spring') spring(strength); else if (edge > 0) return;
    else if (e === 'wait') { edge = 5; ui.toast('Die Gegend wird nachgeladen', 'Gleich geht es weiter.', 2.5); }
    else if (e === 'edge') { edge = 5; ui.toast('Hier ist die Gemeindegrenze', 'Bitte umkehren, hinter dir gibt es noch viel zu entdecken.', 3.5); }
  };
  bike.onEvent = (e, strength) => {
    if (e === 'splash' && badi.dive(bike)) { sound.splash(); sound.bump(3); }
    else if (e === 'splash') { sound.splash(); ui.toast('Platsch!', 'Die Aare ist erfrischend. Zurück auf die Strasse.', 2.5); put(bike.position.x, bike.position.z); }
    else if (e === 'crash' || e === 'kerb') sound.bump(strength); else if (e === 'spring') spring(strength);
    else if (e === 'land') { sound.bump(strength * 0.7); if (bike.airTime > 1) ui.toast('Hopp!', `${bike.airTime.toFixed(1).replace('.', ',')} Sekunden in der Luft`, 1.8); }
    else if (e === 'wait') { if (edge <= 0) { edge = 5; ui.toast('Die Gegend wird nachgeladen', 'Gleich geht es weiter.', 2.5); } }
    else if (edge <= 0) { edge = 5; ui.toast('Hier ist die Gemeindegrenze', 'Bitte wenden, hinter dir gibt es noch viel zu entdecken.', 3.5); }
  };
  life.signals.onRemark = (title, text) => { if (playing) ui.toast(title, text, 4); };
  life.onGreet = (text, at) => ui.bubble(text, at);
  life.cyclists.onBell = distance => sound.answer(distance);
  crows.folk = life.folk; crows.onCaw = (distance, side, rook, times) => sound.caw(distance, side, rook, times);

  const eye = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), aim = new THREE.Vector3(), from = new THREE.Vector3();
  let camHeading = me.heading, t = 0, tripod: [THREE.Vector3, THREE.Vector3, number] | null = null;
  const follow = (dt: number) => {
    const body = me.body, p = body.position, back = input.back ? Math.PI : 0, foot = !me.riding;
    let d = body.heading - camHeading; d = Math.atan2(Math.sin(d), Math.cos(d));
    camHeading = snap ? body.heading : camHeading + d * Math.min(1, dt * 4.2);
    const h = (firstPerson ? body.heading : camHeading) + back, s = Math.sin(h), c = Math.cos(h);
    if (firstPerson && foot) eyes.walk(dt, walker, back !== 0, snap, camera.aspect, want, aim);
    else if (firstPerson) eyes.update(dt, bike, world, back !== 0, snap, camera.aspect, want, aim);
    else if (jet.docking) { const s = Math.sin(SQUARE.heading), c = Math.cos(SQUARE.heading); want.set(SQUARE.x + s * 3.2 + c * 2.6, SQUARE.y + 2.4, SQUARE.z + c * 3.2 - s * 2.6); aim.set(p.x, p.y + 1.15, p.z); }
    else if (me.state === 'fly') { // from behind and a little above, further away with speed; whoever is high sees more of the town below
      let far = 4.3 + Math.min(4.5, body.speed * 0.13); const up = p.y + 1.7 + far * 0.2; for (let q = 0.9; q <= far; q += 0.5) if (jet.hard(p.x - s * q, p.z - c * q, up - 0.9)) { far = Math.max(1.2, q - 0.5); break; }
      want.set(p.x - s * far, 0, p.z - c * far); want.y = Math.max(up, world.surface(want.x, want.z, up) + 0.6); aim.set(p.x + s * 5, p.y + 1.5 - Math.min(2.2, jet.height * 0.05), p.z + c * 5);
    }
    else {
      let far = (foot ? 3.5 : 4.4) + Math.min(2, Math.abs(body.speed) * 0.13);
      let floor = p.y; // behind somebody who rides down stairs it rises
      for (let q = 0.3; q <= far; q += 0.3) { floor = Math.max(floor, world.surface(p.x - s * q, p.z - c * q, floor)); if (q > 0.7 && world.blocked(p.x - s * q, p.z - c * q, floor) && !(foot && stands.over(p.x - s * q, p.z - c * q))) { far = Math.max(1.1, q - 0.5); break; } }
      want.set(p.x - s * far, 0, p.z - c * far);
      want.y = Math.max(p.y + 1.15 + far * 0.24, world.surface(want.x, want.z, Math.max(floor, p.y + 1)) + 0.7) + body.jolt * 0.5;
      aim.set(p.x + s * 3, p.y + 1.25 + body.jolt * 0.5, p.z + c * 3);
    }
    if (!firstPerson) want.y = Math.min(want.y, Math.min(world.bores.ceiling(want.x, want.z, p.y), lowRoof(want.x, want.z, p.y)) - 0.4);
    const k = snap || firstPerson ? 1 : jet.docking ? 1 - Math.exp(-dt * 3) : me.state === 'fly' ? 1 - Math.exp(-dt * 16) : Math.min(1, dt * 11);
    eye.lerp(want, k); look.lerp(aim, k); snap = false;
    if (!firstPerson) world.bores.keep(eye, 0.4);
  };

  const quiet = () => sound.update(0, 0, false, Infinity);
  /** Everything a picture shows, moved on by `dt` seconds, but for the picture itself. */
  const advance = (dt: number) => {
    headset?.poll(dt); // first, as it may let the game wait
    t += dt; edge -= dt; bumped -= dt;
    const open = document.querySelector('dialog[open]') !== null || headset?.paused === true;
    if (open) input.release();
    if (playing && !open && !away) {
      const wet = badi.under > 0; if (!wet) me.update(dt, headset ? headset.controls(input.read()) : input.read()); ui.offer(me.offer(), me.riding || me.state === 'fly' && !touching(), me.state === 'fly' ? jet.left < 60 ? 0 : me.speed : me.speed, dt); ui.flight(jet.worn ? jet.left : -1, jet.height, jet.auto);
      const bath = badi.update(me.state === 'fly' ? 0 : dt, me.body, camera.position); if (bath === 'wade') sound.wade();
      if (bath === 'out') { const { season, snow } = current(); snap = true; ui.toast('Platsch!', season === 'winter' || snow ? 'Brrr, Winterschwimmen! Zurück am Beckenrand.' : 'Das Becken ist tief. Tropfnass zurück am Beckenrand.', 3); }
      if (me.body.isStuck) { ui.stuck(); me.speed = 0; }
      if (me.state !== 'fly') for (const { f, g } of finds) if (g.visible && Math.hypot(f[2] - me.position.x, f[4] - me.position.z) < 3.4 && Math.abs(f[3] - me.position.y) < 5) { const all = ui.collect(f[0], f[1]); sound.found(); if (all) party(all > 1); }
    }
    else badi.update(0, me.body, camera.position);
    if (!open && !away && life.update(dt, me.position) && bumped <= 0 && playing) {
      bumped = 1.5; sound.bump(5); me.speed *= -0.4; ui.toast('Hoppla!', 'Das war knapp.', 1.5);
    }
    for (const { f, g } of finds) { g.visible = !ui.found.has(f[0]); g.children[0].rotation.y = t * 1.4; g.children[0].position.y = 0.35 + Math.sin(t * 2) * 0.12; }
    follow(dt); if (!open && !away) crows.update(dt, me.position, camera);
    if (!playing || flight > 0) {
      // The opening flight circles bridge, Stadthaus and churches, beginning above the station, then glides down to the bike.
      const a = t * 0.045 + 2.2;
      from.set(-130 + Math.sin(a) * 430, 500, -60 + Math.cos(a) * 430);
      if (playing) flight = Math.max(0, flight - dt / 3.2);
      const k = playing ? THREE.MathUtils.smootherstep(flight, 0, 1) : 1;
      camera.position.lerpVectors(eye, from, k);
      camera.lookAt(want.lerpVectors(look, aim.set(-130, 398, -60), k));
    } else { camera.position.copy(eye); camera.lookAt(look); if (firstPerson) camera.rotateZ(eyes.roll); }
    if (tripod) { camera.position.copy(tripod[0]); camera.lookAt(tripod[1]); }
    if (rocket?.on) { input.read(); rocket.view(dt, camera); }
    const own = tripod !== null || firstPerson && !flight, fov = tripod ? tripod[2] : own ? eyes.fov : 62 + Math.min(12, Math.abs(me.speed) * 0.75);
    if (own ? camera.fov !== fov : Math.abs(camera.fov - fov) > 12.5) { camera.fov = fov; camera.updateProjectionMatrix(); }
    else if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
    headset?.head(camera, dt); if (show && !show.update(dt)) show = null;
    // In a tunnel the bike's lamp is on by day too, and daylight fades on bike and rider.
    const [gloom, lampLight] = world.bores.cave(me.position.x, me.position.z, me.position.y);
    matter.cave.value.set(gloom, lampLight); bike.light.intensity = !me.riding ? 0 : Math.max(headlamp, THREE.MathUtils.smoothstep(gloom, 0.5, 0.8)) * 60; bike.shine();
    tunnels.update(camera.position, bike, bike.light.intensity / 60);
    if (headlamp) {
      const { x, z } = me.position, near: (readonly [number, number[]])[] = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of [world.tile(x + a * TILE, z + b * TILE)?.objects]) for (const l of [...o?.lamp ?? [], ...o?.spotlamp ?? [], ...o?.disclamp ?? []]) { const d = Math.hypot(l[0] - x, l[2] - z); if (d < 200) near.push([d, l]); }
      for (const l of [...mastLights(world), ...lights(world), ...stationLights()]) { const d = Math.hypot(l[0] - x, l[2] - z); if (d < 200) near.push([d, l]); }
      near.sort((x, y) => x[0] - y[0]);
      lamps.forEach((l, i) => { const q = near[i]?.[1]; if (q) l.position.set(q[0], q[1] + 5.6, q[2]); });
    }
    if (!away) tiles.update(dt, me.position.x, me.position.z, me.heading, me.speed, playing ? undefined : 10);
    ground.update(camera.position, dt); school.update(dt); kerbs.update(camera.position); nature.update(camera.position, dt); sky.update(camera.position, rocket?.on ? rocket.reach : playing && !flight ? 130 + Math.min(330, jet.height * 3.2) : 620, dt);
    // The rocket lifts only what is drawn of a body, and hides it.
    const drawn = (b: Bike | Walker) => rocket?.on ? { position: b.group.position, heading: b.heading } : b;
    contact.update(drawn(bike), world, bike.shown && (me.riding || Math.hypot(bike.position.x - me.position.x, bike.position.z - me.position.z) < 90)); soles.update(drawn(walker), world, !me.riding && !firstPerson && jet.height < 1 && walker.group.visible); sound.thrust(playing && !open ? jet.thrust : 0); stands.update(dt, me.position.x, me.position.z); parking.update(camera); fine?.update(me.position.x, me.position.z); snow.update(dt, camera.position, playing && me.riding ? bike : null);
    if (headset?.paused) quiet(); else if (rocket?.on) sound.update(0, rocket.wind, false, Infinity); else sound.update(dt, Math.abs(me.speed), playing && me.riding && !bike.pedalling && !bike.airborne, life.trainDistance);
    ui.update(dt, me.position, me.heading, me.speed, camera, me.riding ? null : bike.position);
  };
  const draw = () => { if (headset?.on) headset.draw(camera); else { if (rocket?.above) rocket.draw(camera); else post.render(scene, camera); rocket?.veil(camera); } };
  const frame = (dt: number) => { advance(dt); draw(); };

  await surfaces; step('shaders'); reach('shaders');
  const fine = device.kind !== 'phone' ? null : new FineParts(scene, trimbach.group); fine?.pack(me.position.x, me.position.z);
  // The night of a show is not the hour that somebody chose.
    const switches: Switches = { get hour() { return show?.own ?? hour; }, set hour(h) { show?.choose(); hour = h; mood(); }, get mist() { return mist; }, set mist(on) { mist = on; mood(); }, get muted() { return sound.muted; }, set muted(off) { sound.muted = off; } };
  const game: Game = { renderer, scene, bike, sky, ground, nature, life, lamps, snow: snow.group, buildings: buildings.group, fronts: device.fronts ? buildings.group.children.find(o => o.children.length > 100) : undefined, extras: [gardens.group], folk: [crows.group], start: () => { const was = firstPerson; table.end(); begin(); flight = 0; me['halt'] = 0; if (!was) actions.view(); return () => { firstPerson = was; me.firstPerson(was); eyes.leave(bike); snap = true; }; },
    switches, road: actions.road, bell: actions.bell, quiet, street: () => world.street(me.position.x, me.position.z, me.position.y), firs: () => ui.firs, notes: f => { ui.onToast = f; },
    map: { box: [world.minX, world.minZ, world.maxX, world.maxZ], draw: (g, v) => ui.drawMap(g, v, me.position), show: done => ui.atlas.show(done), hide: () => ui.atlas.hide(), jump } };
  // Before the shaders, because the headset knows which ones are needed first.
  if (door) { headset = new (await import('./vr/mode')).HeadsetMode(game, camera.far, door); await headset.dress?.(); }
  // While the graphics card is at the shaders, the streets are peopled.
  await Promise.all([compiled(renderer, scene, camera, post.target, counted(life.filling(me.position.x, me.position.z, me.position.y), PIECES.shaders, s => reach('shaders', s))), post.compile()]);
  if (vr) { headset ??= new (await import('./headset')).Headset(game, camera.far); await headset.prepare(camera); }
  // Geometry and textures go to the graphics card while the start button still waits. First everything finds its place: people and cyclists learn from the drawing where the eye is.
  step('first picture'); reach('first picture'); ground.far.settle(); advance(0); await breath(); await inSlices(counted(warming(renderer, scene, camera, () => post.dry(scene, camera)), PIECES.picture, s => reach('first picture', s))); post.dried(); draw(); table.cover();
  // For a look back after a crash: where and with how much. The count walks through the scene, so it is made rarely.
  const groups: [string, THREE.Object3D][] = [['Boden', ground.group], ['Gebäude', buildings.group], ['Strassen', street.group], ['Randsteine', kerbs.group], ['Bäume', nature.group], ['Leben', life.group], ['Parkierte Autos', parking.group], ['Raben', crows.group], ['Velo', bike.group], ['Veloständer', stands.group], ['Tunnel', tunnels.group]];
  const count = () => { let bytes = 0; for (const t of world.loaded) for (const v of Object.values(t)) if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) bytes += v.byteLength; memory = estimate(groups, renderer, sky.sun.shadow.map, bytes); };
  let since = 0, frames = 0, pace = 0, ridden = 0, turns = 0;
  const line = () => `${Math.round(memory.reduce((n, m) => n + m[1], 0))} MB, ${pace} Bilder/s, Punkte x${ratio.toFixed(2)}, q${post.level}, ${tiles.count} Kacheln`;
  count(); if (showInfo) panel(() => `${line()}\n${memory.map(([n, m]) => `${n} ${m.toFixed(0)}`).join(', ')}`);
  // The clock of the first picture may show a time from before the start, by seconds on a busy computer: it is the first to count from, and time never runs backwards.
  // With a step below zero the houses drawn for the distance stood in the middle of the town, snow fell in summer and people were stretched over the sky.
  let last = Infinity, slow = 0;
  rise(1);
  const loop = (now: number) => {
    const real = Math.max(0, now - last) / 1000; last = now;
    frame(Math.min(0.05, real)); if (dead) return;
    frames++; since += real; if (playing) ridden += Math.min(1, real);
    if (since > 3) { pace = Math.round(frames / since); frames = since = 0; if (turns++ % (showInfo ? 2 : 8) === 0) count(); mark(ridden, `${me.position.x.toFixed(0)},${me.position.z.toFixed(0)}`, line()); }
    if (headset?.tick(real)) return;
    if (rocket?.on) { slow = 0; return; }
    // Drop the expensive passes, then the resolution, when the graphics card cannot keep up.
    slow = real > 0.028 && real < 0.5 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 60 && post.level) { quality(post.level - 1); slow = 0; }
    else if (slow > 60 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.8); slow = 0; size(); }
  };
  document.body.classList.add('ready'); page.offer(); tiles.started = true; step('ready');
  // Glasses only now: whoever puts them on is in the town at once, never on the table, and there is one loop. On a lost picture nothing begins, so that the note about it stays true.
  // The clock of the game stands until it is seen: its first picture is the one that has just been drawn.
  table.leave(camera, loop, () => { arrived = true; if (dead) return; headset?.offer?.(page.pressed); if (page.pressed) begin(); });
  if (import.meta.env.DEV) Object.assign(window, { velo: { show: () => show, rocket: () => rocket, party, sound, gold: matter.gold, headset, game, jet, badi, robot: async (both = false) => { const m = await import('./robot'); return m.robot(await m.everywhere(fetcher), 50, both); }, leaks: async () => (await import('./leaks')).leaks(world, scene, renderer), unreachable: async () => { const m = await import('./robot'); return m.unreachable(await m.everywhere(fetcher), me.position.x, me.position.z); }, world, tiles, bike, me, walker, stands, input, life, parking, crows, setSeason, renderer, scene, camera, ui, get arrived() { return arrived; }, begin: () => { table.end(); begin(); }, frame, put, actions, land: () => { flight = 0; snap = true; }, quality,
    /** Looks from a fixed spot, heights above the ground: velo.look([x, z, h], [x, z, h], opening angle); velo.look() goes back to the bike. */
    look: (from?: number[], to?: number[], fov = 62) => { const p = ([x, z, h]: number[]) => new THREE.Vector3(x, world.terrain(x, z) + h, z); tripod = from && to ? [p(from), p(to), fov] : null; },
    info: () => ({ ...renderer.info.render, ratio, level: post.level }) } });
}

main().catch((e: unknown) => {
  console.error(e); fault(String(e)); finish('closed'); if (showInfo) panel(() => '');
  mute(); document.getElementById('headset')?.remove(); cover?.failed('Olten konnte nicht geladen werden. Bitte Seite neu laden (WebGL 2 nötig).');
});
