import * as THREE from 'three';
import { shared, pickLights, flashLight, pens, tier } from '../render/materials.js';
import { Input } from '../core/input.js';
import { Audio } from '../core/audio.js';
import { CameraRig } from './camera.js';
import { FigureRenderer } from './figure.js';
import { Effects } from './fx.js';
import { ImpactFx } from './impactfx.js';
import { Player } from './player.js';
import { Weapons, WEAPON_DEFS, GRADE } from './weapons.js';
import { Enemies } from './enemies.js';
import { Vehicles } from './vehicles.js';
import { Parachute } from './parachute.js';
import { Nightlife } from './nightlife.js';
import { Civilians } from './civilians.js';
import { Traffic } from './traffic.js';
import { HUD } from '../ui/hud.js';
import { Album, ALL_OPEN } from '../ui/album.js';
import { Inventions } from './inventions.js';
import { BuildTray } from './buildtray.js';
import { Links } from './links.js';
import { Clouds } from './clouds.js';
import { setSlabRes } from './designbuild.js';
import { Materialize } from './materialize.js';
import { Signals } from './signals.js';
import { Perf } from './perf.js';
import { Telemetry } from './telemetry.js';
import { AirDraw } from '../ui/airdraw.js';
import { Bubbles } from '../ui/bubbles.js';
import { Police } from './police.js';
import { Dialog } from '../ui/dialog.js';
import { Pickups } from './pickups.js';
import { AirSketches } from './airsketch.js';
import { StreetLife } from './streetlife.js';
import { Vignettes } from './vignettes.js';
import { Ambient } from './ambient.js';
import { BLUEPRINTS } from './blueprints.js';
import { DRIVER_SEAT } from './traffic.js';
import { CarRenderer, KINDS } from '../render/cars.js';
import { buildWeaponModel } from './items.js';
import { openWall } from '../world/rooms.js';
import { BLACK_INK } from '../render/LineBatch.js';
import { clamp, smoothstep, dampAngle, GFX, STYLE } from '../core/util.js';
import { lookFrame } from '../render/look.js';
import { groundHeight } from '../world/layout.js';
import { DayNight } from './daynight.js';
import { Weather } from './weather.js';
import { Rhythm } from './rhythm.js';
import { Shutters } from './shutters.js';
import { Soundscape } from './soundscape.js';
import { Radio } from './radio.js';
import { CityMap } from '../ui/citymap.js';
import { Phone } from '../ui/phone.js';
import { GPS } from './gps.js';
import { Friendship } from './friend.js';
import { Settings } from '../core/settings.js';
import { DepthTrial } from '../render/depthtrial.js';
import { Pace } from './pace.js';
import { Pad } from '../core/gamepad.js';
import { SaveGame, SLOTS, SLOT_NAMES } from './save.js';
import { Routines } from './routines.js';
import { Workers } from './workers.js';
import { Crowds } from './crowds.js';
import { Events } from './events.js';
import { Reactions } from './reactions.js';
import { FarCrowd } from './farcrowd.js';
import { ShopCrowd } from './shopcrowd.js';
import { Animals } from './animals.js';
import { Voices } from './voices.js';
import { Talkers } from './talkers.js';
import { Minds } from './minds.js';
import { Days } from './days.js';
import { Brain } from './brain.js';
import { FaceLab } from './facelab.js';
import { Fleet } from './fleet.js';
import { Damage } from './damage.js';
import { Garage } from './garage.js';
import { shoreNear } from './rides.js';
import { PaintShop } from '../ui/paintshop.js';
import { Climb } from './climb.js';
import { Swim } from './swim.js';
import { Ragdolls } from './ragdoll.js';
import { Skills } from './skills.js';
import { dress, armorBar } from './wardrobe.js';
import { Chase } from './chase.js';
import { Heli } from './heli.js';
import { Arrest } from './arrest.js';
import { Lose } from './lose.js';
import { Gangs } from './gangs.js';
import { Arsenal } from './arsenal.js';
import { Wheel } from '../ui/wheel.js';
import { Money, fmt } from './money.js';
import { Ink } from './ink.js';
import { Properties } from './properties.js';
import { MallLife } from './mall.js';
import { Knock } from './knock.js';
import { Graffiti } from './graffiti.js';
import { SketchPad } from '../ui/sketchpad.js';
import { MiniGames } from '../ui/minigame.js';
import { Calendar } from './calendar.js';
import { Festival } from './festival.js';
import { PrologueSet } from './prologue/set.js';
import { Prologue, PROLOGUE_ON } from './prologue/director.js';
import { ArtNight } from './artnight.js';
import { Arcade } from './arcade.js';
import { Casino } from './casino.js';
import { Parties } from './parties.js';
import { Fire } from './fire.js';
import { Gadgets } from './gadgets.js';
import { FreeDraw } from '../ui/freedraw.js';
import { Finds } from './finds.js';
import { Vision } from './vision.js';
import { Places } from './places.js';
import { Boxing } from './boxing.js';
import { Signs } from './signs.js';
import { Fuse } from './fuse.js';
import { Gear } from './gear.js';
import { BrokenBridge } from './mission.js';
import { drawLandmarks } from '../world/mainland/landmarks.js';
import { Fairground } from './fairground.js';
import { ArenaGame } from './arenagame.js';

import { tr } from '../core/lang.js';
import { carParkHold } from './drawlock.js';
// (the police helicopter's searchlight on the ground: ROADMAP 6.2)
const HELI_LIGHT = [1.0, 0.95, 0.8];
// (your headlights' colour on the road at night: ROADMAP 4.3)
const HEADLIGHT = [1.0, 0.92, 0.74];
// (ROADMAP 11.43: the steps of what is least seen, given up when the frames are slow before any of
// the picture's sharpness - applyDetail; 11.45: only what is not seen to go - nothing is taken out
// of the picture)
const DETAIL_MAX = 2;

// things a photo of a billboard can be taken past (only buildings hide a board)
const PHOTO_SEE_THROUGH = new Set(['board', 'pole', 'fence', 'rail', 'tree', 'prop', 'car', 'cover']);
const BOARD_SAMPLES = [[0, 0], [-0.38, -0.32], [0.38, -0.32], [-0.38, 0.32], [0.38, 0.32]];

const $ = (id) => document.getElementById(id);

const GRADE_TEXT = {
  perfect: (n) => tr(`ציור מושלם! ה${n} חזק במיוחד`, `Perfect drawing! The ${n} is extra strong`),
  good: (n) => tr(`ציור טוב — ה${n} מוכן`, `Good drawing — the ${n} is ready`),
  wonky: (n) => tr(`יצא עקום… ה${n} יעבוד רק חלקית`, `It came out crooked… the ${n} will only partly work`),
  fail: (n) => tr(`ציירת לא טוב — יצא ${n} מקולקל`, `Not a good drawing — you got a broken ${n}`),
};
// (the new pages, ROADMAP 4.8, say it the way Hebrew does: the name made definite (bp.the), the
// words agreeing with it (bp.g: m, f, or p for plural))
const AGREE = { m: [tr('חזק', 'strong'), tr('מוכן', 'ready'), tr('יעבוד', 'will work'), tr('יצא', 'came out'), tr('מקולקל', 'broken')], f: [tr('חזקה', 'strong'), tr('מוכנה', 'ready'), tr('תעבוד', 'will work'), tr('יצאה', 'came out'), tr('מקולקלת', 'broken')], p: [tr('חזקים', 'strong'), tr('מוכנים', 'ready'), tr('יעבדו', 'will work'), tr('יצאו', 'came out'), tr('מקולקלים', 'broken')] };
const GRADE_THE = {
  perfect: (bp, a) => tr(`ציור מושלם! ${bp.the} ${a[0]} במיוחד`, `Perfect drawing — ${bp.the} is extra strong!`),
  good: (bp, a) => tr(`ציור טוב — ${bp.the} ${a[1]}`, `Good drawing — ${bp.the} is ready`),
  wonky: (bp, a) => tr(`יצא עקום… ${bp.the} ${a[2]} רק חלקית`, `It came out crooked… ${bp.the} will only partly work`),
  fail: (bp, a) => tr(`ציירת לא טוב — ${a[3]} ${bp.name} ${a[4]}`, `Not a good drawing — the ${bp.name} came out broken`),
};

export class Game {
  constructor(ctx) {
    Object.assign(this, ctx);
    this.clock = new THREE.Clock();
    this.time = 0;
    this.state = 'title'; // title | play | paused | dead
    this.focus = new THREE.Vector3();
    this.stuck = [];
    this.goalFlags = { photo: false, hidden: false, drew: false, bpWeapon: false, perfect: false, kills: 0, car: false, drove: false, heavy: false, heavyDrawn: false };
    this.lastLookInput = 0;
  }

  async init() {
    // (v5, ROADMAP 18.9: the loading page given a breath now and then as all this is made - main.js
    // breathe; null where it is not yet time)
    const breath = (label, f) => (this.breathe ? this.breathe(label, f) : null);
    const { scene, camera, world } = this;
    this.input = new Input(this.renderer.domElement, this.touch);
    this.audio = new Audio();
    this.camRig = new CameraRig(camera, world.collision);
    // (R41: the people - their pens, the hero's pictures, the city's 72 kinds of person - made a part at a time where the loading page
    // breathes: all at once it held the owner's computer 5 s, the bar standing still; f, how far they are)
    this.figures = new FigureRenderer(scene, !!this.breathe);
    const steps = this.figures.bodies.steps;
    if (steps) {
      for (const f of steps) {
        const b = breath('folk', f);
        if (b) await b;
      }
      this.figures.bodies.steps = null;
    }
    await breath('init');
    // (v5: from how far a person is drawn in the simple shapes, render/people.js: on a phone's
    // small screen a person 40 m away is some 20 pixels tall)
    this.figures.bodies.lodFar = this.pipe.low ? 32 : 55;
    // (ROADMAP 13.7: the city's people's pictures written straight into their atlases)
    this.figures.bodies.setRenderer(this.renderer);
    this.figures.bodies.detailFar = this.pipe.low ? 28 : 60;
    this.detail = 0;
    this.bubbles = new Bubbles(this.pipe.overlay);
    // (a word not shown through a wall: ui/bubbles.js)
    this.bubbles.col = this.world.collision;
    this.fx = new Effects(this);
    // (ROADMAP 28.27) what a shot does where it lands, by what it is made of
    this.impactfx = new ImpactFx(this);
    this.cars = new CarRenderer(scene);
    await breath('init');
    this.vehicles = new Vehicles(this);
    this.chute = new Parachute(this);
    this.materialize = new Materialize(this);
    this.traffic = new Traffic(this);
    await breath('init');
    this.signals = new Signals(this);
    this.player = new Player(this);
    this.perf = new Perf(this);
    // (what the game is like on this device, kept where it can be read: game/telemetry.js)
    this.tele = this.params && this.params.has('test') ? null : new Telemetry(this);
    // (the frames' pace: as many as can be, or a steady beat - game/pace.js, a choice in the settings)
    this.pace = new Pace(this);
    this.civilians = new Civilians(this);
    this.enemies = new Enemies(this);
    this.weapons = new Weapons(this);
    this.hud = new HUD(this);
    await breath('init');
    this.police = new Police(this);
    this.pickups = new Pickups(this);
    // a few drinks at the Neon Bar (or one ice cream too fast): the page sways for a while
    // (after(t, fn): something to do t seconds from now, game time - the busker's dance ends)
    this.inkwell = {
      tipsy: 0,
      flipping: false,
      timers: [],
      after(t, fn) {
        this.timers.push({ t, fn });
      },
      update(dt) {
        this.tipsy = Math.max(0, this.tipsy - dt * 0.02);
        if (!this.timers.length) return;
        for (const tm of this.timers) tm.t -= dt;
        const due = this.timers.filter((tm) => tm.t <= 0);
        if (due.length) {
          this.timers = this.timers.filter((tm) => tm.t > 0);
          due.forEach((tm) => tm.fn());
        }
      },
    };
    this.dialog = new Dialog(this);
    // the hour of the day: the sun, the moon, the lamps (game/daynight.js)
    this.daynight = new DayNight(this);
    // and the weather (game/weather.js): grey skies, rain, storms, the morning fog
    this.weather = new Weather(this);
    // and the life of the city by the hour (game/rhythm.js): rush hours, who is out, shops shut
    this.rhythm = new Rhythm(this);
    this.inBar = false;
    // the outlines redrawn a few times a second: lively on a big screen, calm on a phone
    this.boilOn = !this.touch;
    this.album = new Album(this);
    await breath('init');
    // (ROADMAP 15.5) the inventions you made and kept (not with ?classic)
    this.inventions = new Inventions(this);
    // (ROADMAP 28) the parts tray: how things are put on a ride (not with ?classic)
    this.tray = this.classic ? null : new BuildTray(this);
    // (ROADMAP 28.6: a phone makes the designed parts' big surfaces coarser - under half their triangles, the same to look at)
    if (this.touch) setSlabRes(0.6);
    // (ROADMAP 28.15: a ride on a cable, clamped to another, on its roof - game/links.js)
    this.links = this.classic ? null : new Links(this);
    this.album.onAdd = (id) => this.onAlbumAdd(id);
    this.airdraw = new AirDraw(this);
    this.airsketch = new AirSketches(this);
    this.streetlife = new StreetLife(this);
    // (v5, ROADMAP 11.17: the friend you drew - her name, her words, her home: game/friend.js)
    this.friend = this.classic ? null : new Friendship(this);
    // (v5, ROADMAP 11.17: the rides on Palisade Pier - the big wheel, the coaster, the carousel)
    this.fair = this.classic || !this.world.landmarks ? null : new Fairground(this);
    await breath('init');
    // (v5, ROADMAP 11.17: game night at the Bayfront Arena - the players, the crowd, the score)
    this.arenaGame = this.classic ? null : new ArenaGame(this);
    // (ROADMAP 29.5) the boxing gym's ring and its work: a bout you really fight, the mitts, the bags (game/boxing.js)
    this.boxing = this.classic ? null : new Boxing(this);
    // (v5, ROADMAP 11.17: the people of the mainland's malls)
    this.mallLife = new MallLife(this);
    this.vignettes = new Vignettes(this);
    this.ambient = new Ambient(this);
    this.nightlife = new Nightlife(this);
    // the shops' shutters (made last: what was there before keeps its numbers)
    this.shutters = new Shutters(this);
    // the sounds of the city around you (game/soundscape.js)
    this.soundscape = new Soundscape(this);
    // the car radio (game/radio.js)
    this.radio = new Radio(this);
    // the map of the whole city (ui/citymap.js): M, a tap on the minimap, the pause menu
    this.citymap = new CityMap(this);
    // the phone (ui/phone.js): the map, a camera, its photos, the settings
    this.phone = new Phone(this);
    this.phoneCam = false;
    // and the way to a destination marked on it (game/gps.js)
    this.gps = new GPS(this);
    // a gamepad, if there is one (core/gamepad.js)
    this.pad = new Pad(this);
    // the saves (game/save.js): the autosave, three slots, "continue" on the title page
    this.saves = new SaveGame(this);
    // everyday life on the benches, at the bus stops, at the café tables (game/routines.js);
    // ?classic leaves the street as it was before (the "same picture" check)
    this.classic = this.params.has('classic');
    // (the player's word: at the start he only draws - rubbing the city out comes later, if at all:
    // unlockErase. ?erase: on from the start, for trying it; ?classic: as it always was)
    this.canErase = this.classic || this.params.has('erase');
    this.routines = new Routines(this);
    // people at work in the street: sweepers, the postman, couriers, a traffic officer, road
    // works, the market's sellers (game/workers.js)
    this.workers = new Workers(this);
    // who walks where: suits downtown, tourists on the promenade, grandparents and families in the
    // park, young people on the alleys' corners (game/crowds.js)
    this.crowds = new Crowds(this);
    await breath('init');
    // what happens now and then: a hold-up, a bump in the traffic, a chase, somebody who fell, a
    // street show, a protest, a wedding in the park (game/events.js)
    this.events = new Events(this);
    // how people react: they gather round, film it, help the hurt; now and then a scuffle
    // (game/reactions.js)
    this.reactions = new Reactions(this);
    // the crowd further down the street, drawn cheaply (game/farcrowd.js)
    this.farCrowd = new FarCrowd(this);
    // (v5, ROADMAP 11.35) the people in the mall's other stores, drawn cheaply (game/shopcrowd.js)
    this.shopCrowd = new ShopCrowd(this);
    // cats in the alleys, little birds on the park's lawns (game/animals.js)
    this.animals = new Animals(this);
    // what people say, and answer; aloud too, if asked for (game/voices.js)
    this.voices = new Voices(this);
    // (ROADMAP 13.8: a few of the city's people talking, aloud, near where you come in)
    this.talkers = new Talkers(this);
    // (ROADMAP 13.9: what the city's people think of you, remember and pass on)
    this.minds = new Minds(this);
    // (intelligence round) a day of their own for everybody out near you: going somewhere, for a reason
    this.days = new Days(this);
    // (ROADMAP 13.10: how they take what happens round them, each their own way)
    this.brain = new Brain(this);
    // (ROADMAP 14.1) the face lab (?facelab): the portraits' test bench - game/facelab.js
    this.facelab = new FaceLab(this);
    await breath('init');
    // the rest of the street's traffic: trucks, motorbikes, the garbage truck, taxis waved down,
    // an ambulance, a fire engine (game/fleet.js)
    this.fleet = new Fleet(this);
    // the cars' damage you can see: dents, the glass, a flat, a bumper off, smoke, fire
    // (game/damage.js)
    this.damage = new Damage(this);
    // the service station: the body shop, the paint shop, the wash, the pumps, your parking
    // (game/garage.js, ui/paintshop.js; not with ?classic: then there is no station)
    this.garage = new Garage(this);
    this.paintshop = this.classic ? null : new PaintShop(this);
    // (up walls and fences, up the fire escapes and the ladders onto the roofs: ROADMAP 5.1)
    this.climb = this.classic ? null : new Climb(this);
    // (in the bay and under it: ROADMAP 5.2)
    this.swim = this.classic ? null : new Swim(this);
    // (the bare fists, second after the pencil: ROADMAP 5.4)
    if (!this.classic) this.weapons.addFists();
    // (bodies thrown by a car or a blast fall like real ones: ROADMAP 5.5)
    this.ragdolls = this.classic ? null : new Ragdolls(this);
    // (the police after you in a car: shoves, cars across the road, roadblocks; ROADMAP 6.1)
    this.chase = this.classic ? null : new Chase(this);
    // (the police helicopter's searchlight and marksman: ROADMAP 6.2)
    this.heli = this.classic ? null : new Heli(this);
    // (hands up, arrested instead of killed, a night at the police station: ROADMAP 6.3)
    this.arrest = this.classic ? null : new Arrest(this);
    // (getting away: their eyes, and another car or other clothes; ROADMAP 6.4)
    this.lose = this.classic ? null : new Lose(this);
    // (the Inkblots and the Erasers: their turf, their wars, what the Erasers rub out; ROADMAP 6.5)
    this.gangs = this.classic ? null : new Gangs(this);
    // (magazines and reloading, the stationery shops' refills, the weapon wheel: ROADMAP 6.6)
    this.arsenal = this.classic ? null : new Arsenal(this);
    this.wheel = this.classic ? null : new Wheel(this);
    // (the wallet and the bank, the prices, what comes in and what goes out: ROADMAP 8.1)
    this.money = this.classic ? null : new Money(this);
    // (what the drawings are drawn with, and better tools to draw them: ROADMAP 9.4)
    this.ink = this.classic ? null : new Ink(this);
    // (the club, the motel, the arcade and the café that can be yours: ROADMAP 8.2)
    this.props = this.classic ? null : new Properties(this);
    // (bins, benches, newspaper boxes, mailboxes, crates and the roadblocks' cones fly when a car
    // hits them; a hydrant knocked off sprays: ROADMAP 8.3)
    this.knock = this.classic ? null : new Knock(this);
    // (drawing on the world: graffiti on the walls, a tattoo of your own - ROADMAP 9.3)
    this.sketchpad = this.classic ? null : new SketchPad(this);
    // (ROADMAP 12.1) the games inside the game: a sheet of their own over the city
    this.minigames = this.classic ? null : new MiniGames(this);
    this.graffiti = this.classic ? null : new Graffiti(this);
    if (this.graffiti) this.phone.addApp({ id: 'graffiti', name: tr('גרפיטי', 'Graffiti'), glyph: 'spray', fill: '#ffd0a6' });
    // (fire that spreads, and the fire engine that comes: ROADMAP 8.4)
    this.fire = this.classic ? null : new Fire(this);
    // (drawings that solve problems: a ladder, a ramp, a bridge, an umbrella, a key - ROADMAP 9.2)
    this.gadgets = this.classic ? null : new Gadgets(this);
    // (running, shooting, driving, drawing and fighting get better with doing them: ROADMAP 5.6)
    this.skills = this.classic ? null : new Skills(this);
    // (ROADMAP 11.6: drawing freehand, on the move - whatever is drawn becomes a weapon or a
    // vehicle by its shape. Q; the album's drawing in the air is T)
    // (ROADMAP 11.9, the sample: ?lab, or the page that sets SC_LAB) the steadied hand and the
    // quick signs
    this.lab = !this.classic && (this.params.has('lab') || (typeof window !== 'undefined' && !!window.SC_LAB));
    this.signs = this.lab ? new Signs(this) : null;
    // (ROADMAP 28: clouds nobody sees through, in the game itself - a car's smoke screen; the lab's own are its signs')
    this.smokes = this.signs || new Clouds(this);
    // (ROADMAP 11.20) a part drawn onto a thing - your car, you, your gun, a police car (since 11.30
    // drawing on your car is in the regular game too, asked for; the rest of the lab stays there)
    this.fuse = this.classic ? null : new Fuse(this);
    // (ROADMAP 11.28) what the things of the pen do: the turbo, the rewind, the missiles, the dome...
    this.gear = this.fuse ? new Gear(this) : null;
    // (ROADMAP 11.23) the lab's first mission: the broken bridge - drawing on your car to get over
    this.mission = this.lab ? new BrokenBridge(this) : null;
    this.freedraw = this.classic ? null : new FreeDraw(this);
    // (ROADMAP 29.5) drawings found in the city: the start kit, what is locked till found, the drawings on the walls
    this.finds = this.classic ? null : new Finds(this);
    // (R27) the special vision: the colours turned up, the city slowed, the nearest hidden blueprint lit (game/vision.js)
    this.vision = this.classic ? null : new Vision(this);
    // (ROADMAP 29.5) the places built for the finds: the racing garage, the car park's roof, the helipad, the surf
    // club, the mechanic's van (game/places.js) - built once the opening story is over, one a frame
    this.places = this.classic ? null : new Places(this);
    if (this.skills) this.phone.addApp({ id: 'skills', name: tr('כישורים', 'Skills'), glyph: 'skills', fill: '#bfe7a6' });
    if (this.money) this.phone.addApp({ id: 'bank', name: tr('בנק', 'Bank'), glyph: 'bank', fill: '#fff3c4' });
    if (this.props) this.phone.addApp({ id: 'props', name: tr('נכסים', 'Property'), glyph: 'deed', fill: '#c8f0b0' });
    // (ROADMAP 12.3, 12.4) the city's week of events, and the festival on the water
    this.calendar = this.classic ? null : new Calendar(this);
    this.festival = this.classic ? null : new Festival(this);
    // (v5, ROADMAP 18) the prologue's pieces of the city: the Sunset Wheel, the ice cream stand,
    // Michael's boards, the two car parks (game/prologue/set.js)
    this.prolSet = this.classic ? null : new PrologueSet(this);
    // (and the prologue itself, THE LAST SUNSET: told at the start of a new game - game/prologue/director.js;
    // once it has been told, its pieces stay in the city - all but the wheel)
    this.prologue = this.classic ? null : new Prologue(this);
    const telling = !!(this.prologue && this.prologue.wants());
    // (built now, with the city, also when it is about to be told: its shaders made and its pieces on
    // the graphics card while the game loads - built when the film began, they stopped its opening
    // shot for a second or more, and again as each of them first came into the picture)
    if (this.prolSet && !this.lab && (telling || this.params.has('prolset') || (this.prologue && this.prologue.done) || !PROLOGUE_ON)) this.prolSet.build({ wheel: telling || this.params.has('prolset') || !(this.prologue && this.prologue.done) });
    // (ROADMAP 12.5) Paintwood's Walls, and Art Night in them
    this.artnight = this.classic ? null : new ArtNight(this);
    if (this.places) this.places.build();
    await breath('init');
    // (ROADMAP 12.7) INK ARCADE on Inkwood Boulevard
    this.arcade = this.classic ? null : new Arcade(this);
    // (ROADMAP 12.8) PALACE OF INK, the casino on the bay
    this.casino = this.classic ? null : new Casino(this);
    // (ROADMAP 12.9) the parties: NEON INK's big night
    this.parties = this.classic ? null : new Parties(this);
    if (this.calendar) this.phone.addApp({ id: 'events', name: tr('אירועים', 'Events'), glyph: 'music', fill: '#ffb3d9' });
    // (not with ?classic: the phone's buttons where the new ones fit, css/style.css)
    document.body.classList.toggle('nc', !this.classic);
    this.drawPick = null; // the photo the pencil opens with
    this.nudgeDraw = false; // a new photo nobody drew yet: the pencil button wiggles
    this.drewOnce = false;
    this.drawBtnKey = '';
    // eyes over hiding spots
    for (const h of world.hideSpots) {
      this.fx.marks.push({ rect: 'eye', x: h.x, y: 2.6, z: h.z, size: 0.75, visible: false, alpha: 0.85, spot: h });
    }
    this.respawn();
    if (this.album.has('paint')) this.goalFlags.photo = true;
    // (every blueprint open: the goals about finding them are done already)
    if (ALL_OPEN) this.goalFlags.car = this.goalFlags.heavy = true;
    this.updateGoals();
    this.hud.updateWeapon();
    this.bindUI();
    const free = this.params.get('free');
    if (free) {
      const v = free.split(',').map(Number);
      this.freeCam = v;
    }
    const tp = this.params.get('tp');
    if (tp) {
      const v = tp.split(',').map(Number);
      // (v5, ROADMAP 11.17: out on the mainland, what is around you is built first)
      if (world.mainland) world.mainland.fill({ x: v[0], z: v[1] });
      this.player.spawn(v[0], v[1], v[2] || 0);
      this.camRig.yaw = v[2] || 0;
    }
  }

  __bp(id) {
    return BLUEPRINTS[id];
  }

  bindUI() {
    $('start-btn').addEventListener('click', () => this.start());
    $('resume-btn').addEventListener('click', () => this.resume());
    $('map-btn').addEventListener('click', () => this.openMap());
    $('continue-btn').addEventListener('click', () => this.continueGame());
    $('minimap-wrap').addEventListener('click', () => this.openMap());
    $('respawn-btn').addEventListener('click', () => this.respawnFromDeath());
    this.bindSettings();
    // the city's clock: how long a day is (or the hour standing still), and a jump to an hour
    const dn = this.daynight;
    const sel = $('opt-clock');
    sel.value = [24, 48, 96, 0].includes(dn.dayMin) ? String(dn.dayMin) : '48';
    sel.addEventListener('change', (e) => dn.setDayLength(parseFloat(e.target.value)));
    for (const b of document.querySelectorAll('#pause .hours [data-h]')) {
      b.addEventListener('click', () => {
        dn.setHour(parseFloat(b.dataset.h));
        $('clock-now').textContent = dn.clock;
      });
    }
    // the weather: let the sky decide, or keep one
    const ws = $('opt-weather');
    ws.value = this.weather.mode;
    ws.addEventListener('change', (e) => this.weather.setMode(e.target.value));
    // (ROADMAP 19: the test route's button also at the top of the pause menu on a phone - at the bottom
    // it was 606 pixels down a sheet of which a phone shows 356)
    for (const id of ['bench-btn', 'bench-btn-top']) {
      $(id).addEventListener('click', () => {
        this.resume();
        this.perf.startBench();
      });
    }
    this.input.on('lock', (locked) => {
      // (the phone's camera: losing the pointer takes it down, back to the phone)
      if (this.phoneCam) {
        if (!locked && !this.touch) this.phone.camBack();
        return;
      }
      // (the free drawing's page out: the mouse is drawing - a lock that came late is let go again;
      // ROADMAP 15.5: a dialog up, the same - its answers are clicked)
      const plDraw = !!(this.prologue && this.prologue.draw && this.prologue.draw.on);
      // (the prologue's drawing just put away: the mouse asked back for the camera - not given, or not
      // yet, is no reason to pause the film)
      const plShut = !!(this.prologue && this.prologue.draw && performance.now() - (this.prologue.draw.shutAt || -1e9) < 1500);
      if (locked && ((this.freedraw && this.freedraw.open) || this.dialog.isOpen || plDraw)) {
        this.input.releaseLock();
        return;
      }
      if (!locked && this.state === 'play' && !plDraw && !plShut && performance.now() - (this.input.releasedAt || -1e9) > 600 && !this.airdraw.open && !(this.freedraw && (this.freedraw.open || performance.now() - this.freedraw.shutAt < 1500)) && !this.album.open && !this.dialog.open && !this.dialog.justClosed && !(this.paintshop && this.paintshop.open) && !(this.sketchpad && this.sketchpad.open) && !(this.minigames && this.minigames.open) && !this.inkwell.flipping && !this.perf.reportOpen && !this.touch && !this.input.lockFailed) this.pause();
    });
  }

  // the settings (core/settings.js): as they were kept, shown in the pause menu, kept again when
  // changed. What the device decides by itself (null) follows the device.
  bindSettings() {
    const S = (this.settings = new Settings());
    // (the smart drawing, render/pipeline.js: the player's choice, where the drawing has float
    // pixels and not with ?classic; ?taa=0 or ?taa=1 decides instead of the setting)
    const smartCan = !this.classic && this.pipe.hdr;
    const smartForced = this.params.has('taa') ? this.params.get('taa') !== '0' : null;
    // (?pace=auto, 60, 30 or free decides instead of the setting)
    const paceForced = this.params.has('pace') ? this.params.get('pace') : null;
    // (the drawing in two passes or in one, render/pipeline.js setPensMode: on a computer whose
    // graphics card can, main.js; ?pens=auto, two or one decides instead of the setting)
    const pensCan = pens.can;
    const pensForced = ['auto', 'two', 'one'].includes(this.params.get('pens')) ? this.params.get('pens') : null;
    const dev = { boil: this.boilOn, reflections: this.pipe.reflections, quality: shared.uQuality.value > 0.5 };
    const pick = (k) => (S.v[k] === null ? dev[k] : S.v[k]);
    const apply = () => {
      const v = S.v;
      this.audio.setEnabled(v.sound);
      for (const k of ['fx', 'music', 'radio']) this.audio.setVolume(k, v[k]);
      this.input.sensitivity = v.sens;
      this.input.invertY = v.invertY;
      this.hud.subtitles = v.subtitles;
      if (!v.subtitles) this.hud.radio(null);
      this.voices.setSpoken(v.voices && v.sound);
      this.boilOn = pick('boil');
      this.pipe.reflections = pick('reflections');
      shared.uQuality.value = pick('quality') ? 1 : 0;
      this.pipe.taa = smartCan && (smartForced !== null ? smartForced : !!v.smart);
      // (round 22, the player's word: a steady 30 frames a second on a phone - the drawing's size kept
      // to what holds it, game/pace.js; free on a computer, as it always was)
      const paceDev = v.pace === 'device' ? (this.touch ? '30' : 'free') : v.pace;
      this.pace.setMode(paceForced !== null ? paceForced : paceDev);
      this.pipe.setPensMode(pensForced !== null ? pensForced : v.pens);
      if (!!v.perf !== !!this.perf.on) this.perf.toggle(v.perf);
      // (every blueprint open, or found in the city: ROADMAP 9.1, not with ?classic)
      if (!this.classic) this.setAllOpen(v.allOpen);
    };
    const show = () => {
      const v = S.v;
      $('opt-allbp').checked = v.allOpen;
      if ($('opt-allpins')) $('opt-allpins').checked = !!v.allPins;
      $('opt-sound').checked = v.sound;
      $('opt-vol-fx').value = v.fx;
      $('opt-vol-music').value = v.music;
      $('opt-vol-radio').value = v.radio;
      $('opt-sens').value = v.sens;
      $('opt-invert').checked = v.invertY;
      $('opt-drive').value = v.touchDrive;
      $('opt-drive-row').classList.toggle('hidden', !this.touch || this.classic);
      // (ROADMAP 11.24: drawing on your car - a part said, then drawn, or as in 11.22)
      $('opt-carpen').value = v.carPen;
      $('opt-carpen-row').classList.toggle('hidden', !this.fuse);
      $('opt-subs').checked = v.subtitles;
      $('opt-voices').checked = v.voices;
      $('opt-boil').checked = pick('boil');
      $('opt-look').checked = pick('reflections');
      $('opt-magic').checked = pick('quality');
      $('opt-smart').checked = this.pipe.taa;
      $('opt-smart').disabled = !smartCan;
      $('opt-pace').value = this.pace.mode;
      $('opt-pens').value = this.pipe.pensMode;
      $('opt-pens').disabled = !pensCan;
      $('opt-pens-row').classList.toggle('hidden', !pensCan);
      $('opt-perf').checked = v.perf;
    };
    const box = (id, k) => $(id).addEventListener('change', (e) => {
      S.set(k, e.target.checked);
      apply();
    });
    // (a slider is heard while it moves, and kept when it is let go)
    const slider = (id, k) => {
      const el = $(id);
      el.addEventListener('input', () => {
        S.v[k] = parseFloat(el.value);
        apply();
      });
      el.addEventListener('change', () => {
        S.v[k] = parseFloat(el.value);
        S.save();
      });
    };
    box('opt-sound', 'sound');
    slider('opt-vol-fx', 'fx');
    slider('opt-vol-music', 'music');
    slider('opt-vol-radio', 'radio');
    // (R29: no radio in the game - game/radio.js disabled: nor its volume in the settings)
    if (this.radio && this.radio.disabled && $('opt-vol-radio') && $('opt-vol-radio').closest('label')) $('opt-vol-radio').closest('label').style.display = 'none';
    slider('opt-sens', 'sens');
    box('opt-invert', 'invertY');
    box('opt-subs', 'subtitles');
    box('opt-voices', 'voices');
    box('opt-boil', 'boil');
    box('opt-look', 'reflections');
    box('opt-magic', 'quality');
    box('opt-smart', 'smart');
    box('opt-perf', 'perf');
    box('opt-allbp', 'allOpen');
    // (R26, the owner's own checks: every blueprint on the map, hidden ones too)
    // (?pins=all - a link that turns it on for the owner's checks; ?pins=off - off again)
    const pinsQ = this.params && this.params.get('pins');
    if (pinsQ === 'all' || pinsQ === 'off') {
      S.v.allPins = pinsQ === 'all';
      S.save();
      if ($('opt-allpins')) $('opt-allpins').checked = S.v.allPins;
    }
    if ($('opt-allpins')) box('opt-allpins', 'allPins');
    $('opt-pace').addEventListener('change', (e) => {
      S.set('pace', e.target.value);
      apply();
    });
    $('opt-pens').addEventListener('change', (e) => {
      S.set('pens', e.target.value);
      apply();
    });
    // (a phone at the wheel: the driving buttons or the stick - read as the car is driven, updatePrompts)
    $('opt-drive').addEventListener('change', (e) => S.set('touchDrive', e.target.value));
    $('opt-carpen').addEventListener('change', (e) => S.set('carPen', e.target.value));
    // F3 keeps its choice too
    this.perf.onToggle = (on) => {
      if (!this.perf.bench) S.set('perf', on);
    };
    $('reset-btn').addEventListener('click', () => {
      S.reset();
      apply();
      show();
      this.hud.toast(tr('ההגדרות חזרו להתחלה', 'Settings reset to default'), 'info', 1.8);
    });
    apply();
    show();
  }

  // (ROADMAP 9.1) every blueprint open to draw, or found in the city: the goals about finding them
  // follow
  setAllOpen(on) {
    if (this.album.allOpen === on && this._openSet) return;
    this._openSet = true;
    this.album.setOpen(on);
    const has = (id) => this.album.has(id);
    this.goalFlags.car = on || has('car');
    this.goalFlags.heavy = on || has('tank') || has('copter');
    this.goalFlags.photo = this.goalFlags.photo || has('paint');
    this.updateGoals();
  }

  start(o = {}) {
    const intro = false;
    const title = $('title');
    if (intro) {
      // the title card slides off the desk, then the camera dives into the notebook
      title.classList.add('leaving');
      setTimeout(() => title.classList.add('hidden'), 480);
    } else title.classList.add('hidden');
    this.audio.init();
    this.state = 'play';
    this.input.enabled = !intro;
    if (!intro) this.hud.show();
    if (this.touch) {
      if (!intro) $('touch').classList.remove('hidden');
      try {
        if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
      } catch (e) {
        // optional
      }
    } else {
      this.input.requestLock(true);
    }
    // (v5, ROADMAP 18) a new game opens with its prologue: no welcome, no hints - the city first (not
    // a saved game carried on: continueGame)
    if (!o.saved && this.prologue && this.prologue.wants()) {
      this.prologue.begin();
      return;
    }
    const welcome = () => {
      this.hud.toast(tr('ברוכים הבאים ל־Beyond the Outline', 'Welcome to Beyond the Outline'), 'info', 2.4);
      // (R26: under the start kit's rules the game's own words say what to do - game/finds.js coach)
      if (this.finds && this.finds.rules) return;
      setTimeout(() => {
        // (ROADMAP 11.6) the free drawing first: anything at all, on the run
        if (this.freedraw) {
          this.hud.toast(this.touch ? tr('העיפרון ✏ — ציירו באוויר נשק או רכב: כל המסך הוא הדף', 'The pencil ✏ — draw a weapon or a ride in the air: the whole screen is your page') : tr('Q — ציירו באוויר נשק או רכב, גם תוך כדי ריצה', 'Q — draw a weapon or a ride in the air, even on the run'), 'info', 4.2);
          // (v5, ROADMAP 11.36) and the library of the drawn city's own weapons, as at the start of
          // the game it always was: picked, then drawn in the air
          setTimeout(() => this.hud.toast(this.touch ? tr('ובעיפרון ← 📒 שרטוטים: אקדח צבע, רובה עפרונות, בזוקת מחקים, חרב סרגל — בוחרים ומציירים', 'And in the pencil → 📒 Blueprints: paint gun, pencil rifle, eraser bazooka, ruler sword — pick one and draw it') : tr('T — ספריית השרטוטים: אקדח צבע, רובה עפרונות, בזוקת מחקים, חרב סרגל — בוחרים ומציירים', 'T — the blueprint library: paint gun, pencil rifle, eraser bazooka, ruler sword — pick one and draw it'), 'info', 5), 4600);
        }
        else if (this.album.allOpen) this.hud.toast(this.touch ? tr(`כל השרטוטים פתוחים: לוחצים על ${this.drawTap} ובוחרים מה לצייר`, `All blueprints are open: tap ${this.drawTap} and pick what to draw`) : tr(`כל השרטוטים פתוחים: ${this.drawKey} — בוחרים מה לצייר`, `All blueprints are open: ${this.drawKey} — pick what to draw`), 'info', 4);
        else if (!this.album.has('paint')) this.hud.toast(this.touch ? tr('צלמו את השרטוט שממול (כפתור המצלמה)', 'Photograph the blueprint in front of you (the camera button)') : tr('צלמו את השרטוט שממול (F)', 'Photograph the blueprint in front of you (F)'), 'info', 3.5);
      }, 2600);
    };
    welcome();
    // (drawn in software, main.js: said once more, in play)
    if (this.pipe.software && !this.params.has('test')) setTimeout(() => this.hud.toast(tr('המשחק מצויר בלי כרטיס מסך, ולכן הוא איטי: מדליקים "האצת חומרה" בהגדרות הדפדפן', 'The game is drawn without the graphics card, so it is slow: turn on "hardware acceleration" in your browser\'s settings'), 'warn', 10), 7000);
  }

  // (ROADMAP 9.3) the sheet for a graffiti over the wall in front of you: the game waits under it
  spray(fromPhone = false) {
    if (!this.graffiti || (this.state !== 'play' && !fromPhone)) return;
    if (!this.graffiti.wallAhead()) {
      this.graffiti.start();
      if (fromPhone) this.resume(false);
      return;
    }
    this.state = 'paused';
    this.voices.hush();
    this.graffiti.start(() => this.resume(false));
  }

  // the phone: out of the pocket (the game waits), and back in
  openPhone() {
    if (this.phone.isOpen || this.state !== 'play') return;
    if (this.airdraw.open || this.album.open || this.dialog.open || this.perf.bench || this.citymap.open) return;
    this.state = 'paused';
    this.voices.hush();
    this.input.releaseLock();
    this.phone.open();
  }

  onPhoneClosed() {
    this.resume(false);
  }

  // the pause menu over a game already waiting (the phone's settings)
  showPauseMenu() {
    this.state = 'paused';
    this.refreshSaves();
    $('clock-now').textContent = this.daynight.clock;
    $('pause').classList.remove('hidden');
  }

  // ------------------------------------------------------------------ saves
  // the title page: a save to go on from (the newest, or the one asked for before the page
  // started again to load it)
  async showContinue() {
    const S = this.saves;
    // (round 22b: until the story has been played to its end, the one way in is the story itself -
    // a save from before it, or from the middle of it, would be the city without it)
    if (this.prologue && PROLOGUE_ON && !this.prologue.done && !this.prologue.param && !this.params.has('test')) return;
    const want = S.takePending();
    const h = want ? await S.header(want) : await S.latest();
    if (!h || this.state !== 'title') return;
    this.continueSlot = h.slot;
    $('continue-meta').textContent = `${SLOT_NAMES[h.slot]} · ${h.text}`;
    $('continue-btn').classList.remove('hidden');
    const sb = $('start-btn');
    sb.classList.remove('primary');
    sb.textContent = tr('משחק חדש', 'New game');
  }

  async continueGame() {
    if (!this.continueSlot || this.state !== 'title') return;
    // (round 22b: the city after the story - the wheel it took away gone from it, built at the start
    // for a new game's story all the same)
    if (this.prolSet && this.prologue && this.prologue.done && !this.prolSet.wheelGone) this.prolSet.removeWheel();
    this.start({ saved: true });
    await this.saves.load(this.continueSlot);
  }

  // the pause menu's saves: each slot, what is in it, save / load (loading asks twice)
  async refreshSaves() {
    const box = $('save-rows');
    const rows = [];
    for (const slot of SLOTS) rows.push([slot, await this.saves.header(slot)]);
    box.innerHTML = '';
    for (const [slot, h] of rows) {
      const row = document.createElement('div');
      row.className = 'save-row';
      const name = document.createElement('div');
      name.className = 'save-name';
      name.innerHTML = `<b>${SLOT_NAMES[slot]}</b><span>${h ? h.text : tr('ריקה', 'Empty')}</span>`;
      row.appendChild(name);
      // (a slot's buttons are always in the same places: what it cannot do is only not seen)
      {
        const sv = document.createElement('button');
        sv.className = 'btn mini';
        sv.textContent = tr('שמירה', 'Save');
        if (slot === 'auto') sv.style.visibility = 'hidden';
        sv.addEventListener('click', async () => {
          if (!this.saves.canSave()) {
            this.hud.toast(this.police.level > 0 ? tr('אי אפשר לשמור כשהמשטרה מחפשת אתכם', 'You can\'t save while the police are after you') : tr('אי אפשר לשמור עכשיו', 'You can\'t save right now'), 'bad', 2.2);
            return;
          }
          await this.saves.save(slot);
          this.refreshSaves();
        });
        row.appendChild(sv);
      }
      {
        const ld = document.createElement('button');
        ld.className = 'btn mini';
        ld.textContent = tr('טעינה', 'Load');
        if (!h) ld.style.visibility = 'hidden';
        ld.addEventListener('click', () => {
          if (!ld.classList.contains('sure')) {
            ld.classList.add('sure');
            ld.textContent = tr('בטוח? שוב', 'Sure? Again');
            return;
          }
          this.saves.loadFresh(slot);
        });
        row.appendChild(ld);
      }
      box.appendChild(row);
    }
  }

  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused';
    this.voices.hush();
    this.refreshSaves();
    $('clock-now').textContent = this.daynight.clock;
    $('pause').classList.remove('hidden');
    this.input.releaseLock();
  }

  resume(gesture = true) {
    $('pause').classList.add('hidden');
    this.state = 'play';
    this.audio.init();
    if (!this.touch) this.input.requestLock(gesture);
  }

  // the city's map: the game waits under it (from the pause menu or the phone, closing it goes
  // back there)
  openMap(from = null) {
    if (this.citymap.open) return;
    if (from === 'phone') {
      this.mapFrom = 'phone';
    } else if (this.state === 'play') {
      if (this.airdraw.open || this.album.open || this.dialog.open || this.perf.bench) return;
      this.state = 'paused';
      this.voices.hush();
      this.mapFrom = 'play';
    } else if (this.state === 'paused') {
      $('pause').classList.add('hidden');
      this.mapFrom = 'pause';
    } else return;
    this.input.releaseLock();
    this.citymap.show();
  }

  onMapClosed() {
    if (this.mapFrom === 'phone') this.phone.open();
    else if (this.mapFrom === 'pause') {
      $('clock-now').textContent = this.daynight.clock;
      $('pause').classList.remove('hidden');
    } else this.resume(false);
  }

  respawn() {
    const s = this.world.spawn;
    this.player.spawn(s.x, s.z, s.yaw);
    this.camRig.yaw = s.yaw;
    this.camRig.pitch = -0.08;
  }

  respawnFromDeath() {
    $('death').classList.add('hidden');
    // drawn weapons are lost (you need to draw them again), the album stays
    while (this.weapons.slots.length > this.weapons.keep) {
      const sl = this.weapons.slots.pop();
      this.weapons.removeModel(sl);
    }
    this.weapons.select(0);
    this.weapons.projectiles = [];
    if (this.player.armor > 0) {
      this.player.armor = 0;
      dress(this.player.fig.look, false);
    }
    this.enemies.reset();
    this.bubbles.clear();
    this.police.reset();
    for (const c of this.traffic.list) if (c.police) c.mode = c.crew && c.crew.length ? 'patrol' : 'leave';
    this.respawn();
    this.state = 'play';
    if (!this.touch) this.input.requestLock(true);
    this.hud.toast(tr('צוירת מחדש במחבוא', 'Redrawn at the hideout'), 'info');
  }

  onPlayerDeath() {
    if (this.player.inVehicle) this.exitVehicle(true);
    this.player.mode = 'dead';
    // (ROADMAP 8.1) half the cash in your pockets is erased with you; the bank keeps the rest
    if (this.money) {
      const lost = this.money.onDeath();
      $('death-money').textContent = lost ? tr(`חצי מהמזומן שבכיס נמחק: ${fmt(lost)}. הכסף בבנק שמור.`, `Half the cash in your pocket was erased: ${fmt(lost)}. The money in the bank is safe.`) : '';
    }
    if (this.airdraw.open) this.airdraw.close(false, true);
    this.state = 'dead';
    this.audio.play('fail');
    setTimeout(() => {
      $('death').classList.remove('hidden');
      this.input.releaseLock();
    }, 1300);
  }

  onEnemyKilled(e) {
    if (e && e.faction === 'police') this.dropWeapon(e);
    // (a gang member's cash, on the ground: ROADMAP 8.1)
    if (this.money) this.money.fromEnemy(e);
    // (an Eraser leaves some ink behind: ROADMAP 9.4)
    if (this.ink) this.ink.fromEnemy(e);
    if (e && e.faction !== 'gang' && e.faction !== 'monster') return;
    this.goalFlags.kills++;
    this.updateGoals();
  }

  // the gun (or eraser) falls out of a hand that was rubbed out, or off a beaten officer
  dropWeapon(e) {
    const id = e.cfg.gun === 'pen' ? 'pen' : e.cfg.gun === 'm4' ? 'm4' : e.cfg.club === 'eraser' ? 'bigEraser' : null;
    if (!id || e.dropped) return;
    e.dropped = true;
    const h = e.fig.j.handR;
    this.pickups.drop(id, h.x, Math.max(h.y, 0.6), h.z);
  }

  onCrime(kind, x, z) {
    this.police.crime(kind, x, z);
  }

  onCivilianHurt(c) {
    this.reactions.note('hurt', c.pos.x, c.pos.z);
    // (stopping a robber is no crime: game/events.js)
    if (c.criminal) {
      this.events.hurt(c);
      return;
    }
    this.onCrime('hurtCiv', c.pos.x, c.pos.z);
  }

  onCivilianKilled(c) {
    this.reactions.note('hurt', c.pos.x, c.pos.z);
    if (c.criminal) {
      this.events.hurt(c);
      return;
    }
    this.onCrime('killCiv', c.pos.x, c.pos.z);
  }

  // where the city simulation centres itself (in the bar: its street door)
  anchorPos() {
    const p = this.player;
    return p.inVehicle ? p.inVehicle.pos : p.pos;
  }

  // ------------------------------------------------------------------ main loop
  // (ROADMAP 11.43) when the frames are slow, what is least seen is given up first, a step at a time
  // (0: all of it .. DETAIL_MAX), before the picture's sharpness: the reflections, then the
  // shadows, drawn every other frame. (11.45: nothing that can be seen to go - not the people's
  // detail, not the shops' shelves, not the reflections' sharpness)
  applyDetail(k) {
    const pipe = this.pipe;
    this.detail = k;
    pipe.detailReflEvery = k >= 4 ? 3 : k >= 1 ? 2 : 1;
    pipe.detailShadowEvery = k >= 2 ? 2 : 1;
    // (R28, a computer that cannot keep up: two more steps before the sharpness goes - the phone's own tier (the six nearest
    // lamps, the sun's shadow in two taps: measured on a phone, some 7 ms of 63, hardly seen), then the mirror every third frame)
    tier.auto = k >= 3;
  }

  // (ROADMAP 19.13) ?fps: how many frames a second are drawn, at the top of the screen, every second - for walking round and seeing it
  fpsTick() {
    if (this._fps === undefined) this._fps = this.params && this.params.has('fps') ? { n: 0, t0: performance.now(), el: null } : null;
    const F = this._fps;
    if (!F) return;
    F.n++;
    const now = performance.now();
    if (now - F.t0 < 1000) return;
    if (!F.el) {
      F.el = document.createElement('div');
      F.el.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:9999;background:rgba(0,0,0,.62);color:#fff;font:600 14px system-ui,sans-serif;padding:3px 10px;border-radius:8px;pointer-events:none';
      document.body.appendChild(F.el);
    }
    F.el.textContent = tr(`${Math.round((F.n * 1000) / (now - F.t0))} פריימים בשנייה`, `${Math.round((F.n * 1000) / (now - F.t0))} frames per second`);
    // (?fps=2: and under it what the pace has chosen and why, and the processor's and the card's share of a frame - one picture of the
    // screen tells where the time goes)
    if (this.params.get('fps') === '2' && this.pace) {
      const c = this.pace.ctl;
      let extra = '';
      try {
        extra = tr(`${this.pace.line()}\nמעבד ${c && c.cpuE ? c.cpuE.toFixed(1) : '?'}ms · פריים ${c && c.ema ? c.ema.toFixed(1) : '?'}ms · אנשים ${this.civilians ? this.civilians.list.length : '?'}`, `${this.pace.line()}
CPU ${c && c.cpuE ? c.cpuE.toFixed(1) : '?'}ms · frame ${c && c.ema ? c.ema.toFixed(1) : '?'}ms · people ${this.civilians ? this.civilians.list.length : '?'}`);
      } catch (e) {
        extra = String(e && e.message);
      }
      F.el.style.whiteSpace = 'pre-line';
      F.el.style.font = '600 11px system-ui,sans-serif';
      F.el.style.maxWidth = '70vw';
      F.el.textContent += '\n' + extra;
    }
    F.n = 0;
    F.t0 = now;
  }

  renderFrame() {
    // (R36: the page is loading again in the other language, its graphics let go - main.js __releaseGpu: nothing more to draw)
    if (window.__releasing) return;
    this.fpsTick();
    // (ROADMAP 20: the look by where the camera is - render/look.js)
    lookFrame(this);
    // (ROADMAP 19.7, phones: far down a street fewer pens - render/glsl.js drawPens; 'as before' without, game/perf.js)
    // (ROADMAP 19.13: the light version's - 2 - from the middle distance)
    shared.uPenLite.value = GFX.penLite && !GFX.off ? (GFX.lite ? 2 : 1) : 0;
    this.pipe.liteShadowEvery = GFX.lite && !GFX.off ? 2 : 1;
    this.pipe.liteMirror = GFX.lite && !GFX.off;
    // the sun's box follows a point ahead of the camera
    const c = this.camera.position;
    const f = this.camera.getWorldDirection(this._fwd || (this._fwd = new THREE.Vector3()));
    this._sc = this._sc || new THREE.Vector3();
    pickLights(c);
    if (this.world.cull) this.world.cull(c);
    this.world.sky.position.copy(c);
    // (ROADMAP 13.4: deep in the mall's great hall the sun's view of what moves is not drawn)
    this.pipe.sunIndoors = this.mallLife ? this.mallLife.deepInside(c) : false;
    // (ROADMAP 19.11, phones: GFX.hallMirror) deep in the hall no water is seen - the street mirror was drawn there only because the
    // sea's question to the card is asked before the hall's walls are drawn. Dry streets: not drawn there at all ('as before': drawn)
    if (!this.pipe._hallMirror) {
      const P = this.pipe;
      const wanted = P.mirrorWanted.bind(P);
      P._mirrorRaw = wanted;
      P._hallMirror = true;
      // (ROADMAP 20: a phone under the look - the street is wet with no rain: the city is not drawn a second time for it, the wet street
      // holds the sky; with rain, or water in sight, as it always was)
      const dryWanted = () => {
        const wet = shared.uWet.value;
        if (!(P.low && STYLE.k > 0 && this.weather && !(this.weather.wet > 0))) return wanted();
        shared.uWet.value = 0;
        const w = wanted();
        shared.uWet.value = wet;
        return w;
      };
      P.mirrorWanted = () => dryWanted() && !(GFX.hallMirror && !GFX.off && P.sunIndoors && !(shared.uWet.value > 0) && !P.mirrorAlways);
    }
    // (R32, the owner: "on the computer the start must not get stuck". Counted at the start of play and on the title page: the street,
    // wet only by the look (no rain, no water in sight - 0 of 1,259 frames of play saw any), had the whole city drawn a second time
    // into the mirror every frame - 800 thousand triangles and 221 draws on top of 1.4 million, the frames of play 60% heavier than
    // the opening film's at the same spot; on the owner's card (an AMD one in the processor, ROADMAP 11.5) every triangle is paid for.
    // There the street now reads the frame before instead, as the big games' wet streets do (render/pipeline.js fakeMirror, the
    // phone's light version's): no triangle, no draw. Rain, or water in sight: the true mirror, as it was. ?realmirror: as it was)
    {
      const P = this.pipe;
      let lookFake = false;
      // (the street wet with no rain: the look's - and in the opening film's first frame, its wet from the title page, the look
      // already gone: counted, the whole city into the mirror in that frame too)
      if (!P.low && !GFX.off && shared.uWet.value > 0 && P.reflections && P._mirrorRaw && !this.lookMirrorOff && !(this.weather && (this.weather.wet > 0 || this.weather.cur.rain > 0))) {
        if (this._realMirror === undefined) this._realMirror = !!(this.params && this.params.has('realmirror'));
        if (!this._realMirror) {
          const wet = shared.uWet.value;
          shared.uWet.value = 0;
          // (is water in sight? the card's answers polled: true only for the water itself, or a floor's own mirror. Seen, but none of
          // it within 50 m - the sea a strip at the horizon behind the beach, as at the start of the game - the frame before too)
          const water = P._mirrorRaw();
          shared.uWet.value = wet;
          lookFake = !water || (P.floorY === null && !P.waterNear(50));
        }
      }
      P.lookFake = lookFake;
      P.liteMirror = (GFX.lite && !GFX.off) || lookFake;
    }
    // (under the water you see a few metres: ROADMAP 5.2)
    const fog = shared.uFogDensity.value;
    if (this.swim && this.swim.wasUnder) shared.uFogDensity.value = 0.075;
    const sc = this._sc.set(c.x + f.x * 35, 0, c.z + f.z * 35);
    // (game/telemetry.js: while the picture stands still, a part of the drawing timed by itself; and
    // the graphics card's clock on the frame)
    const tele = this.tele;
    if (tele) {
      tele.idleStep(sc);
      tele.frameBegin();
    }
    this.lastCenter = sc;
    this.pipe.render(sc);
    // (ROADMAP 18.9: the film's comic page takes the frame just drawn into its live panel)
    const C = this.prologue && this.prologue.comic;
    if (C && C.pg) C.grab(this.renderer.domElement);
    // (round 13: a picture kept for a memory's flash later - the wheel as it was)
    if (C && C.wantKeep) C.keep(this.renderer.domElement);
    if (tele) tele.frameEnd();
    shared.uFogDensity.value = fog;
  }

  // (R28) the story's film on the screen now (game/prologue/ui.js film)
  filmOn() {
    const P = this.prologue;
    return !!(P && P.active && P.ui && P.ui.filming);
  }

  loop() {
    if (this.params.has('test')) {
      window.__test = { buildWeaponModel, WEAPON_DEFS, BLUEPRINTS };
      // (each test frame finished on the graphics card before the next is asked for: the tests'
      // software card is far slower than the frames come, and fell minutes behind them - the
      // browser's memory growing all the while, until it was closed. ?nosync: as it was)
      const sync = !this.params.has('nosync');
      window.__frame = (n = 1, dt = 1 / 30) => {
        this.perf.frameStart();
        for (let i = 0; i < n; i++) this.update(dt);
        this.perf.afterUpdate();
        this.renderFrame();
        this.perf.frameEnd(dt);
        if (sync) {
          this.pipe.syncGpu();
          this.renderer.setRenderTarget(null);
        }
        return true;
      };
      window.__frame(1);
      return;
    }
    // the drawing keeps its pace: its own resolution follows how long the frames take, with
    // some patience both ways. The screen's own refresh caps how fast a frame can come (16.7 ms
    // at 60 Hz), so keeping up with it counts as fast: a drawing that had to get coarser for a
    // busy moment (an explosion, a chase) gets its sharpness back once the moment has passed.
    const pipe = this.pipe;
    // (the depth first, or not: tried in play, render/depthtrial.js)
    const trial = (this.depthTrial = new DepthTrial(pipe, this.renderer.getContext(), pipe.trialMemo));
    let acc = 0;
    let n = 0;
    let slow = 0;
    let fast = 0;
    let settle = 4;
    // (R28, the owner: "on the computer it must not get stuck when the game starts". Every start began at the full drawing, and
    // a computer that cannot hold it came down a step every four or five seconds of play - half a minute of the opening film and
    // the first of play stuck, each time the game was opened. So: (1) what this computer came down to is kept (by its card and
    // its screen) and the next start begins there; (2) the title page's frames are counted too - by the time Start is pressed the
    // drawing is where it should be; (3) the first seconds decide twice as fast, and a drawing far too slow comes down at once.
    // ?noqmem: as it was)
    const detailMax = (this.detailMax = GFX.phone ? DETAIL_MAX : 4);
    const qOn = !this.params.has('noqmem') && !this.params.has('test');
    const qKey = `bto.q1|${pipe.gpuName || ''}|${Math.round((window.innerWidth * (window.devicePixelRatio || 1)) / 160)}x${Math.round((window.innerHeight * (window.devicePixelRatio || 1)) / 160)}`;
    let qSaved = '';
    const qSave = () => {
      if (!qOn) return;
      const v = JSON.stringify({ d: this.detail, s: +pipe.scale.toFixed(3) });
      if (v === qSaved) return;
      qSaved = v;
      try {
        localStorage.setItem(qKey, v);
      } catch (e) {
        // (no store here: the next start begins at the full drawing, as it did)
      }
    };
    let quick = 30;
    const qFrames = [];
    let vslow = 0;
    if (qOn) {
      try {
        const q0 = JSON.parse(localStorage.getItem(qKey) || 'null');
        if (q0 && typeof q0.s === 'number') {
          this.applyDetail(Math.min(detailMax, Math.max(0, q0.d | 0)));
          pipe.scale = Math.min(pipe.maxScale, Math.max(pipe.minScale, q0.s));
          qSaved = JSON.stringify({ d: this.detail, s: +pipe.scale.toFixed(3) });
          this.qFrom = { d: this.detail, s: pipe.scale };
        }
      } catch (e) {
        // (nothing kept, or not to be read: the full drawing)
      }
    }
    // the scale that was last too slow, and when (it is not tried again for a while)
    let ceiling = Infinity;
    let ceilingAt = -1e9;
    // (the same for the smart drawing's share)
    let ceilingT = Infinity;
    let ceilingTAt = -1e9;
    // a step down has to pay for itself: if a second later the frames are no faster, what holds
    // them up is the processor, not the pixels (a phone often), and the drawing goes back to as
    // sharp as it was. That step is not tried again for a while (a minute, longer each time it
    // does not help), unless the frames get much slower than they were
    let tried = null;
    const hold = { scale: { v: 0, at: -1e9, for: 0, ms: 0 }, taa: { v: 0, at: -1e9, for: 0, ms: 0 }, detail: { v: -1, at: -1e9, for: 0, ms: 0 } };
    const held = (h, v, now, ms) => v <= h.v + 0.001 && now - h.at < h.for && ms < h.ms * 1.3;
    const pace = this.pace;
    const tickBody = (ts) => {
      const perf = this.perf;
      // (the steady pace instead, a choice in the settings, game/pace.js: a frame drawn on a fixed
      // beat of the screen's refreshes, the game moved on by just that much, the drawing's
      // resolution moving a little at a time. Not on the test route, measured as it always was)
      pace.engage(pace.on && !perf.bench);
      if (pace.engaged) {
        const step = pace.beat(ts);
        if (step > 0) {
          // (the frame's own time from here, not from the animation frame's stamp: a browser held
          // up by the card calls it late, and that wait is not the processor's)
          const t0 = performance.now();
          // (round 13: how much longer the frame really took than the game's step - the prologue's
          // film keeps to the real time: rawK, update)
          const rawS = this.clock.getDelta();
          this.rawK = Math.min(Math.max(rawS, step), 0.25) / step;
          perf.frameStart();
          this.update(step);
          perf.afterUpdate();
          const drawn = !this.citymap.covering && !(this.minigames && this.minigames.covering);
          if (drawn) this.renderFrame();
          // (a frame the numbers' own timing made slower, and the two after it, not counted: perf.js)
          pace.sent(t0, performance.now(), drawn && !perf.probeLeft);
          const real = pace.interval / 1000;
          perf.frameEnd(real);
          if (this.tele) this.tele.frame(real, this.state === 'play' && drawn && !perf.probed);
          if (!perf.probed) trial.frame(real, this.state === 'play' && !this.filmOn(), pace.cost);
          pace.frozen = trial.busy;
        }
        requestAnimationFrame(tick);
        return;
      }
      if (pace.justFreed) {
        // (back from the steady pace: the resolution's own pace starts over, a few seconds on)
        pace.justFreed = false;
        acc = 0;
        n = 0;
        slow = 0;
        fast = 0;
        settle = 3;
        tried = null;
        pace.frozen = false;
      }
      const raw = this.clock.getDelta();
      const dt = Math.min(raw, 0.05);
      // (v5, round 13: the real time this frame took - the prologue's script and its film keep to it,
      // as its voices do: on a phone under 20 frames a second the game's own step is held at 50 ms, and
      // the film fell behind its own voices - a second's silence after every line)
      this.rawK = dt > 0 ? Math.min(Math.max(raw, dt), 0.25) / dt : 1;
      // (how long the free pace's frames take: where the steady pace's auto beat begins, pace.js)
      if (!perf.probeLeft) pace.freeFrame(raw);
      perf.frameStart();
      this.update(dt);
      perf.afterUpdate();
      // (under the open map the city is not drawn: the map covers all of it; nor for a moment of
      // the test route, to time the game alone)
      if (!this.citymap.covering && !(this.minigames && this.minigames.covering) && !(perf.bench && perf.bench.noDraw)) this.renderFrame();
      perf.frameEnd(raw);
      // (the test route is measured at the drawing's full quality: the resolution waits; and
      // while the depth first is being tried)
      const live = this.state === 'play' && !perf.bench;
      if (this.tele) this.tele.frame(raw, live && !perf.probed && !this.citymap.covering);
      // (R28: nor over the story's film - its two ways drawn in turns for seconds of the opening flight on a device new
      // to the game: tried once the film is over)
      if (!perf.probed) trial.frame(raw, live && !this.filmOn());
      // (R28: the title page's frames too)
      if ((live || (this.state === 'title' && !perf.bench)) && !trial.busy && !perf.probed) {
        acc += raw;
        n++;
        if (quick > 0) qFrames.push(raw);
      }
      const need = 2;
      if (acc > (quick > 0 ? 0.5 : 1.0) && n > 2) {
        // (at the start the middle frame of the window, not their mean: one frame that stood - a thing being made, sent up -
        // is not what the drawing costs, and a computer whose every frame is slow is still seen for what it is)
        let ms = (acc / n) * 1000;
        if (quick > 0 && qFrames.length > 2) {
          qFrames.sort((x, y) => x - y);
          ms = qFrames[qFrames.length >> 1] * 1000;
        }
        // (the title page's frames carry the faces being made ahead, 5 ms of each - render/people.js: not the drawing's)
        if (this.state === 'title' && this.figures && this.figures.bodies && this.figures.bodies.portraitQueue && this.figures.bodies.portraitQueue.length) ms -= 5;
        qFrames.length = 0;
        if (quick > 0) quick--;
        if (settle > 0) settle--;
        else if (quick > 0 && !tried && ms > 45 && this.detail < detailMax && !held(hold.detail, this.detail, this.time, ms)) {
          // (far too slow at the start - under 22 frames a second, two half-seconds running: all that is least seen given up at
          // once. As every step it has to pay for itself: if the next window is no faster - the processor holds the frames, not
          // the card - it is taken back, below. The sharpness after it by its own steps, as always)
          if (++vslow >= 2) {
            tried = { kind: 'detail', from: this.detail, ms };
            this.applyDetail(detailMax);
            vslow = 0;
            slow = 0;
            fast = 0;
            settle = 1;
          }
        }
        else if (tried) {
          // (the first second after a step down: did it make the frames faster?)
          const h = hold[tried.kind];
          if (ms > tried.ms * 0.92) {
            if (tried.kind === 'taa') {
              pipe.taaFrac = tried.from;
              ceilingT = Infinity;
            } else if (tried.kind === 'detail') {
              this.applyDetail(tried.from);
            } else {
              pipe.scale = tried.from;
              ceiling = Infinity;
            }
            h.v = tried.from;
            h.at = this.time;
            h.for = Math.min(600, h.for ? h.for * 2 : 60);
            h.ms = ms;
            settle = 1;
          } else h.for = 0;
          tried = null;
          slow = 0;
          fast = 0;
        } else {
          // slow: under 40 frames a second; fast: keeping up with a 60 Hz screen
          // (at the start a step down is taken sooner - two half-seconds - but only under 33 frames a second: a computer at a steady
          // 45 would not climb back from it by itself)
          vslow = 0;
          slow = ms > (quick > 0 ? 30 : 25) ? slow + 1 : 0;
          fast = ms < 18.5 ? fast + 1 : 0;
          const now = this.time;
          const cap = now - ceilingAt < 40 ? Math.min(pipe.maxScale, ceiling - 0.05) : pipe.maxScale;
          const capT = now - ceilingTAt < 40 ? Math.min(pipe.taaMax, ceilingT - 0.05) : pipe.taaMax;
          // (v5, ROADMAP 11.43: what is least seen goes first - applyDetail - and only then the
          // sharpness: the drawing's share, its resolution, never under their floors, main.js)
          if (slow >= need && this.detail < detailMax && !held(hold.detail, this.detail, now, ms)) {
            tried = { kind: 'detail', from: this.detail, ms };
            this.applyDetail(this.detail + 1);
            slow = 0;
            fast = 0;
            settle = 2;
          } else if (slow >= need && pipe.taa && pipe.taaFrac > pipe.taaMin + 0.001 && !held(hold.taa, pipe.taaFrac, now, ms)) {
            tried = { kind: 'taa', from: pipe.taaFrac, ms };
            ceilingT = pipe.taaFrac;
            ceilingTAt = now;
            pipe.taaFrac = Math.max(pipe.taaMin, pipe.taaFrac - 0.1);
            slow = 0;
            fast = 0;
            settle = 2;
          } else if (slow >= need && pipe.scale > pipe.minScale && !held(hold.scale, pipe.scale, now, ms)) {
            tried = { kind: 'scale', from: pipe.scale, ms };
            ceiling = pipe.scale;
            ceilingAt = now;
            pipe.scale = Math.max(pipe.minScale, pipe.scale - 0.1);
            slow = 0;
            fast = 0;
            settle = 2;
          } else if (fast >= 3 && pipe.scale < cap - 0.001) {
            pipe.scale = Math.min(cap, pipe.scale + 0.05);
            fast = 0;
            settle = 1;
          } else if (fast >= 3 && pipe.taa && pipe.taaFrac < capT - 0.001) {
            pipe.taaFrac = Math.min(capT, pipe.taaFrac + 0.05);
            fast = 0;
            settle = 1;
          } else if (fast >= 4 && this.detail > 0) {
            // (the sharpness back first; then, with time to spare, what was given up)
            this.applyDetail(this.detail - 1);
            fast = 0;
            settle = 2;
          }
        }
        acc = 0;
        n = 0;
        if (!tried) qSave();
      }
      requestAnimationFrame(tick);
    };
    // (a frame that throws is not the last one: the loop used to be asked for again only by a frame that got to its end, so
    // one error in the middle of one - and the picture stood still for good, the game stuck and nothing said, as on a phone in
    // the test route. Now the error is noted (loopError) and the next frame is asked for all the same)
    const tick = (ts) => {
      // (R36: the page is loading again in the other language, its graphics let go - main.js __releaseGpu: the loop stops)
      if (window.__releasing) return;
      try {
        tickBody(ts);
      } catch (e) {
        this.loopError(e);
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }

  // a frame of the loop threw: the first three in the console, all of them counted, the first and the last kept
  // (the test route's report has them: game/perf.js), and a test route that is running stops there with what it has
  loopError(e) {
    const L = this.loopErrors || (this.loopErrors = { n: 0, first: null, last: null });
    L.n++;
    const msg = e && (e.stack || e.message) ? String(e.stack || e.message).slice(0, 700) : String(e);
    if (!L.first) L.first = msg;
    L.last = msg;
    if (L.n <= 3) console.error('[loop] a frame threw', e);
    if (this.perf && this.perf.loopError) this.perf.loopError(e, L);
  }

  update(dt) {
    const playing = this.state === 'play' || this.state === 'dead';
    if (this.state === 'paused') dt = 0;
    // (round 22: paused - the pause menu, the city's map - the body says so: what floats over the game
    // from outside it (the car's part slots, the story's own layer) put away under the menu,
    // css body.paused)
    const paused = this.state === 'paused';
    if (paused !== this.pausedCls) {
      this.pausedCls = paused;
      document.body.classList.toggle('paused', paused);
    }
    // (a game inside the game on its sheet: the city stands still behind it)
    if (this.minigames && this.minigames.covering) dt = 0;
    // (the weapon wheel open: the city slows right down, ROADMAP 6.6)
    if (this.wheel) {
      this.wheel.update();
      dt *= this.wheel.slow;
    }
    // (ROADMAP 11.21, the lab: the pen out - the city slows right down, time to draw on what is
    // moving; what you see go by as it really goes - the pen, its camera - keeps the real step. The
    // regular game: only in a car - on foot the pen draws on the run, as it did)
    this.realDt = dt;
    // (ROADMAP 15.2) and on foot when it is hot round you - the police after you, just hurt: time to
    // make a thing you know without being shot through it. A breath, not a hiding place: six seconds of
    // it each time the pen comes out, then the city at its pace again
    const fd = this.freedraw;
    const penSlow = !!(fd && fd.isOpen) && this.state === 'play' && (this.lab || fd.carOpen || (this.police && this.police.level > 0) || this.time - this.player.lastHurt < 3);
    this.penSlowT = penSlow ? (this.penSlowT || 0) + dt : 0;
    // (ROADMAP 28: and while a ride is built on from the parts tray, or its quick wheel is out - game/buildtray.js)
    if (this.fuse) dt *= this.fuse.timeK(dt, (penSlow && this.penSlowT < 6) || (!!this.tray && this.tray.slow()));
    // (ROADMAP 11.28: frozen while the rewind runs back, slow a moment after it - game/gear.js)
    if (this.gear) dt *= this.gear.timeK(this.realDt);
    // (v5, ROADMAP 18: the prologue's slow motion - the drawing, the top of the jump)
    if (this.prologue) dt *= this.prologue.timeK();
    // (R28: the faces being made - render/people.js stepPortraits - much more of them a frame where the picture stands
    // still behind a page: the title, the pause menu)
    if (this.figures && this.figures.bodies) {
      this.figures.bodies.portraitMs = this.state === 'play' ? 0 : this.state === 'title' ? 5 : 10;
      this.figures.bodies.filmNow = this.filmOn();
    }
    if (this.vision) {
      this.vision.update(this.realDt);
      dt *= this.vision.timeK();
    }
    if (this.boxing) dt *= this.boxing.timeK(this.realDt);
    this.time += dt;
    shared.uTime.value = this.time;
    // the gamepad first: it presses the same keys the keyboard does
    this.pad.update();
    if (this.weather) this.weather.update(dt);
    if (this.daynight) this.daynight.update(dt);
    if (this.rhythm) this.rhythm.update();
    if (this.shutters) this.shutters.update(dt);
    // the lines' boil: redrawn about five times a second, each thing on a clock of its own (the
    // ink, render/pipeline.js), so the page never jumps all at once; slower at speed in a car.
    // (?classic: whole ticks, the page all at once, as it was)
    if (this.boilOn) {
      if (this.classic) shared.uBoil.value = Math.floor(this.time * 5);
      else {
        const car = this.player.inVehicle;
        const sp = car ? Math.abs(car.speed || 0) : 0;
        this.boilClock = (this.boilClock || 0) + dt * 5 * (1 - 0.6 * smoothstep(8, 25, sp));
        shared.uBoil.value = this.boilClock;
      }
    }
    this.ambient.update(dt);
    if (this.world.update) this.world.update(dt, this.time, this.camera.position);
    // (v5, ROADMAP 11.17) the mainland built where you are going, let go of where you have been
    if (this.world.mainland) {
      const a = this.anchorPos();
      const l = this._lastAnchor || (this._lastAnchor = { x: a.x, z: a.z });
      const k = dt > 0 ? 1 / dt : 0;
      const vel = this._anchorVel || (this._anchorVel = { x: 0, z: 0 });
      vel.x = Math.max(-60, Math.min(60, (a.x - l.x) * k));
      vel.z = Math.max(-60, Math.min(60, (a.z - l.z) * k));
      l.x = a.x;
      l.z = a.z;
      this.world.mainland.update(dt, a, vel);
    }
    // (v5, ROADMAP 11.18: the insides of the shops near you)
    if (this.world.interiors) {
      const a = this.anchorPos();
      this.world.interiors.update(a.x, a.z, 0, 0, a.y);
    }
    const input = this.input;
    const player = this.player;
    const fr = this.figures;
    // dynamic ink (figures, projectiles, particles, beams) is rebuilt every running frame
    if (dt > 0) fr.begin(this.camera);
    // (v5, ROADMAP 18: in the prologue's scenes the keys wait, the camera is the film's)
    const pro = this.prologue && this.prologue.active ? this.prologue : null;
    if (pro) pro.input(input);
    if (playing && !(pro && pro.locked)) this.handleKeys();
    const look = input.consumeLook();
    // (the weapon wheel open: the mouse points at a weapon, not the camera; ROADMAP 6.6)
    if (this.wheel && this.wheel.open) this.wheel.look(look.x, look.y);
    else if (playing && !this.airdraw.open && !(this.freedraw && this.freedraw.open) && !(pro && (pro.holdCam || pro.drawing))) {
      this.camRig.applyLook(look.x, look.y);
      if (look.x || look.y) this.lastLookInput = this.time;
      // (ROADMAP 28.25: on a phone, the crosshair drawn a little to whoever is nearly on it - game/gunhold.js)
      if (dt > 0 && this.weapons && this.weapons.hold) this.weapons.hold.assist(dt, Math.abs(look.x) + Math.abs(look.y) > 1.5);
    }
    if (dt > 0) {
      if (this.boxing) this.boxing.update(dt);
      player.update(dt, input, this.camRig, this.weapons);
      // (round 15: getting into a car, GTA's way - his feet and hands the sequence's: tickEntry)
      if (this.entry) this.tickEntry(dt);
      this.chute.update(dt);
      this.vehicles.update(dt);
      if (!this.classic && player.mode === 'vehicle') player.seatIn(dt);
      // (the prologue's riders in their seats where the car is now - before the people are moved)
      if (this.prologue && this.prologue.seatCast) this.prologue.seatCast();
      this.materialize.update(dt);
      // (ROADMAP 15.2) a vehicle summoned with a touch: in it the moment it is real (still on foot,
      // still beside it)
      // (ROADMAP 15.5) an invention made again: once its car is real, its parts on it one after another
      const iv = this.pendingInv;
      if (iv && !iv.materializing) {
        this.pendingInv = null;
        if (!iv.dead && this.fuse && iv.pendingFull) {
          // (ROADMAP 28: a build of the parts tray made again - each part as it was kept, the pen's things and all)
          iv.pendingParts.forEach((q, i) => {
            const part = { ...JSON.parse(JSON.stringify(q)), t0: this.time, id: Math.random().toString(36).slice(2, 8) };
            this.fuse.justAdded = part;
            this.fuse.popDelay = 120 + i * 180;
            this.fuse.onVehicle(iv, part);
            this.fuse.justAdded = null;
            this.fuse.popDelay = 0;
          });
          if (iv.invName) this.hud.toast(tr(`✦ ${iv.invName} — מוכנה`, `✦ ${iv.invName} — ready`), 'good', 2.6);
        } else if (!iv.dead && this.fuse) {
          iv.pendingParts.forEach((q, i) => {
            const part = { ...q, n: { ...q.n }, at: q.at ? q.at.slice() : [0, 1, 0], dir: q.dir ? q.dir.slice() : null, par: true, t0: this.time, cost: 0, id: Math.random().toString(36).slice(2, 8) };
            this.fuse.justAdded = part;
            this.fuse.popDelay = 120 + i * 180;
            this.fuse.onVehicle(iv, part);
            this.fuse.justAdded = null;
            this.fuse.popDelay = 0;
          });
          if (iv.invName) this.hud.toast(tr(`✦ ${iv.invName} — מוכנה`, `✦ ${iv.invName} — ready`), 'good', 2.6);
        }
        iv.pendingParts = null;
      }
      const av = this.autoEnterV;
      if (av && !av.materializing) {
        this.autoEnterV = null;
        const p = this.player;
        const lockd = !!(this.prologue && this.prologue.carOnly && !this.prologue.mayBoard(av));
        if (!av.dead && !lockd && p.mode === 'foot' && !p.inVehicle && Math.hypot(av.pos.x - p.pos.x, av.pos.z - p.pos.z) < 9) this.enterVehicle(av);
      }
      this.weapons.update(dt);
      if (this.arsenal) this.arsenal.update(dt);
      this.enemies.update(dt);
      this.civilians.update(dt);
      if (this.ragdolls) this.ragdolls.update();
      if (this.skills && this.state === 'play') this.skills.update(dt);
      if (!this.classic) armorBar(this);
      this.farCrowd.update(dt);
      this.streetlife.update(dt);
      this.shopCrowd.update(dt);
      if (this.friend) this.friend.update(dt);
      if (this.fair) this.fair.update(dt);
      if (this.arenaGame) this.arenaGame.update(dt);
      this.mallLife.update(dt);
      this.routines.update(dt);
      this.workers.update(dt);
      this.crowds.update(dt);
      this.days.update(dt);
      this.nightlife.update(dt);
      this.vignettes.update(dt);
      this.airsketch.update(dt);
      this.traffic.update(dt);
      this.fleet.update(dt);
      this.damage.update(dt);
      this.garage.update(dt);
      this.world.objects.update(dt, this.world.bakeShadows, this.camera.position);
      this.police.update(dt);
      if (this.heli) this.heli.update(dt);
      if (this.arrest) this.arrest.update(dt);
      if (this.lose) this.lose.update(dt);
      if (this.gangs) this.gangs.update(dt);
      this.events.update(dt);
      if (this.calendar) this.calendar.update(dt);
      if (this.festival) this.festival.update(dt);
      if (this.prolSet) this.prolSet.update(dt);
      // (the film on the real time: the game's step times how much longer the frame really took -
      // nothing while the game is paused)
      if (this.prologue) this.prologue.update(this.realDt * (this.rawK || 1));
      if (this.artnight) this.artnight.update(dt);
      if (this.arcade) this.arcade.update(dt);
      if (this.casino) this.casino.update(dt);
      if (this.parties) this.parties.update(dt);
      this.reactions.update(dt);
      this.animals.update(dt);
      this.voices.update(dt);
      this.talkers.update(dt);
      this.minds.update(dt);
      this.brain.update(dt);
      this.facelab.update(dt);
      this.pickups.update(dt);
      if (this.knock) this.knock.update(dt);
      if (this.fire) this.fire.update(dt);
      if (this.money) this.money.update(dt);
      if (this.ink) this.ink.update(dt);
      if (this.gadgets) this.gadgets.update(dt);
      if (this.places) this.places.update(dt);
      if (this.finds) this.finds.update(dt);
      if (this.freedraw) this.freedraw.update(this.realDt);
      if (this.signs) this.signs.update(dt);
      if (this.fuse) this.fuse.update(dt);
      if (this.gear) this.gear.update(dt);
      if (this.mission) this.mission.update(dt);
      if (this.props) this.props.update(dt);
      this.inkwell.update(dt);
      this.updateHidden();
      this.gps.update(dt);
      if (this.state === 'play') this.saves.update(dt);
    }
    // (ROADMAP 16.1) in a shop: which one's room you are standing in - the camera comes in nearer
    // there, and stays under its ceiling (this was read and never set: the camera stood off as far as
    // in the street, and up through the ceiling looking down)
    player.indoor = null;
    if (this.streetlife && player.mode === 'foot' && !player.inVehicle) {
      for (const a of this.streetlife.active.values()) {
        const R = a.room;
        if (R && R.inside(player.pos.x, player.pos.z, -0.05, player.pos.y)) {
          player.indoor = R;
          break;
        }
      }
    }
    // (the boxing gym's hall: the camera kept under its trusses - game/placegym.js)
    if (!player.indoor && this.places && player.mode === 'foot' && !player.inVehicle) player.indoor = this.places.roomAt(player.pos.x, player.pos.z, player.pos.y);
    // camera
    // (the look as quick as ever - but through a drawn sight, aimed: below)
    this.camRig.lookK = 1;
    if (this.state === 'title' && !this.freeCam) {
      // behind the title page: drifting slowly up the first boulevard, into the sunset
      const z = -20 + Math.sin(this.time * 0.025) * 70;
      this.camera.position.set(14.5 + Math.sin(this.time * 0.05) * 2, 7.5 + Math.sin(this.time * 0.04) * 1.5, z);
      this.camera.lookAt(1, 4.5, z - 70);
    } else if (this.freeCam && this.state !== 'play') {
      const v = this.freeCam;
      this.camera.position.set(v[0], v[1], v[2]);
      this.camera.rotation.set(v[4] || 0, v[3] || 0, 0, 'YXZ');
    } else if (this.prologue && this.prologue.cam(this.realDt * (this.rawK || 1))) {
      // (the prologue's own shots: game/prologue/director.js)
    } else if (this.fair && this.fair.cam(dt)) {
      // (from the coaster's front car: game/fairground.js)
    } else if (player.inVehicle && this.hoodCam && !this.classic && !player.inVehicle.drawn && (player.inVehicle.kind === 'car' || player.inVehicle.kind === 'bike')) {
      this.hoodView(player.inVehicle, dt);
    } else if (player.inVehicle) {
      const v = player.inVehicle;
      if (v.kind === 'car' && this.time - this.lastLookInput > 1.2 && Math.abs(v.speed) > 2) {
        // drift the camera behind the car
        const want = v.yaw + (v.speed < 0 ? Math.PI : 0);
        let d = want - this.camRig.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.camRig.yaw += d * (1 - Math.exp(-2.5 * dt));
      }
      // (one drawn freehand: as far back as it is big, game/drawncar.js)
      const opt = v.camOpt ? v.camOpt : v.kind === 'tank' ? { dist: 11, height: 3.4, shoulder: 0 } : v.kind === 'copter' ? { dist: 13, height: 3.2, shoulder: 0 } : v.kind === 'bike' ? { dist: v.model ? 4.6 : 5.2, height: v.model ? 2.0 : 2.2, shoulder: 0, fovMul: 1 + Math.min(0.2, v.speedAbs / 150) }
        // (ROADMAP 4.8: on the water, in the air)
        : v.kind === 'boat' ? { dist: v.jet ? 6.4 : 9.5, height: v.jet ? 2.4 : 3.2, shoulder: 0, fovMul: 1 + Math.min(0.15, v.speedAbs / 160) }
        : v.kind === 'plane' ? { dist: 17, height: 4.6, shoulder: 0, fovMul: 1 + Math.min(0.2, v.speedAbs / 200) }
        // (ROADMAP 29.5: the hover bike - a little higher than the motorbike's, it rides higher)
        : v.kind === 'hoverbike' ? { dist: 5.2, height: 2.5, shoulder: 0, fovMul: 1 + Math.min(0.22, v.speedAbs / 140) }
        : { dist: 8.5, height: 3.1, shoulder: 0, fovMul: 1 + Math.min(0.15, v.speedAbs / 200) };
      // (v5, ROADMAP 18: under a car park's deck the camera keeps under the deck over it - lower,
      // closer; game/prologue/garage.js)
      let optC = opt;
      if (this.prolSet && this.prolSet.built) {
        const cy = this.prolSet.ceilingAt(v.pos.x, v.pos.z, v.pos.y || 0);
        if (cy < Infinity) optC = { ...opt, height: Math.min(opt.height || 3.1, Math.max(1.1, cy - (v.pos.y || 0) - 0.55)), dist: Math.min(opt.dist || 8.5, 6.4), maxY: cy - 0.2 };
      }
      // (ROADMAP 11.28: the turbo on - the picture wider, the camera back a little: game/gearmove.js)
      const G = this.gear;
      if (G && (G.fovK > 1.001 || G.camPull > 0.01)) this.camRig.update(dt, v.pos, { ...optC, fovMul: (optC.fovMul || 1) * G.fovK, dist: (optC.dist || 8.5) + G.camPull });
      else this.camRig.update(dt, v.pos, optC);
    } else {
      if (this.airdraw.open) this.camRig.update(dt, player.pos, this.airdraw.camOpts);
      else if (this.chute.open) this.camRig.update(dt, player.pos, { height: 2.6, dist: 8.5, shoulder: 0 });
      else if (this.swim && player.mode === 'swim') this.camRig.update(dt, player.pos, this.swim.camOpts);
      // (thrown: a step further back, the body in the middle, up in the air too; ROADMAP 5.5)
      else if (player.mode === 'rag') {
        const hip = player.fig.j.hip;
        const t = this._ragCam || (this._ragCam = new THREE.Vector3());
        this.camRig.update(dt, t.set(hip.x, Math.max(player.pos.y, hip.y - 0.75), hip.z), { height: 1.3, dist: 4.6, shoulder: 0 });
      }
      else {
        // (ROADMAP 11.11, parts 2: a sight drawn on it - aimed, it zooms, and the look slows to match)
        const wd = this.weapons.current.def;
        // (ROADMAP 28.25: aimed in - game/gunhold.js: the camera in over his shoulder, the look slower)
        const aim = this.weapons.hold.ads;
        const zoom = aim && wd.zoom ? wd.zoom : 1;
        this.camRig.lookK = (aim ? 0.72 : 1) / zoom;
        // (on the big wheel or the carousel: further back, the ride and the view round it)
        const ro = (this.boxing && this.boxing.camOpts()) || (this.fair && this.fair.camOpts()) || (this.arenaGame && this.arenaGame.camOpts());
        // (a game played in the world: the camera held behind you, its screen in front - ui/minigame.js)
        const hold = this.minigames && this.minigames.camHold;
        if (hold) this.camRig.holdAt(dt, hold.pos, hold.look, hold.fov);
        else {
          const IR = player.indoor;
          // (v5, ROADMAP 18: and under a car park's deck, under the deck)
          const gcy = this.prolSet && this.prolSet.built ? this.prolSet.ceilingAt(player.pos.x, player.pos.z, player.pos.y) : Infinity;
          const maxY = IR && IR.height ? IR.floor + IR.height - 0.3 : gcy < Infinity ? gcy - 0.2 : undefined;
          this.camRig.update(dt, player.pos, ro || { aim, aimDist: 1.75, aimShoulder: 0.72, aimFov: 0.24, fovMul: 1 / zoom, height: 1.62 - player.fig.sit * 0.7 - (player.crouched ? 0.45 * (1 - player.coverPop) : 0), dist: IR ? 2.6 : 3.3, maxY });
        }
      }
    }
    // (v5, ROADMAP 18.9: out of the prologue's film, the game's camera eased in from its last picture)
    if (this.prologue && this.prologue.blend) this.prologue.blendCam(this.realDt);
    // (ROADMAP 16.1) the camera brought in close behind you in a narrow place (game/camera.js): you
    // out of its way - its picture would be the back of your head
    const hc = player.fig && player.fig.j && player.fig.j.headC;
    player.camNear = !player.inVehicle && !!hc && this.camera.position.distanceTo(hc) < 0.3;
    // (ROADMAP 11.21) the pen out in the car you drive: the camera close by it, held in its frame
    if (this.fuse && player.inVehicle) this.fuse.sketchCam(player.inVehicle, this.realDt);
    // (ROADMAP 28) the parts tray out: the camera round the ride that is built on
    if (this.tray) {
      this.tray.update(this.realDt);
      this.tray.cam(this.realDt);
    }
    if (this.links) this.links.update();
    if (this.smokes && this.smokes !== this.signs) this.smokes.update();
    const tipsy = this.inkwell.tipsy;
    if (tipsy > 0.05 && this.state === 'play') {
      // a few drinks in: the page sways
      this.camera.rotation.z += Math.sin(this.time * 1.1) * 0.045 * tipsy;
      this.camera.rotation.x += Math.sin(this.time * 0.7 + 1) * 0.02 * tipsy;
    }
    // the opening: the camera comes down out of the page into the street
    if (this.params.has('test') && window.__camOverride) {
      // test hook: fixed camera for screenshots
      const o = window.__camOverride;
      this.camera.position.set(o.pos[0], o.pos[1], o.pos[2]);
      this.camera.lookAt(o.look[0], o.look[1], o.look[2]);
      // (a wide look for a plan of a room)
      if (o.fov && this.camera.fov !== o.fov) {
        this.camera.fov = o.fov;
        this.camera.updateProjectionMatrix();
      }
    }
    // the performance test route drives the camera (and the city's life follows it)
    if (this.perf.bench) this.perf.benchCamera(dt);
    this.camera.updateMatrixWorld();
    // (the ink on its way onto the car, where the camera now sees it: game/partpen.js)
    if (this.fuse) this.fuse.pen.late();
    // (the camera under the bay: the world down there, ROADMAP 5.2)
    if (this.swim) this.swim.frame(dt);
    this.bubbles.update(dt, this.camera);
    if (this.onFrame) this.onFrame(dt);
    this.airdraw.frame(dt);
    // render dynamic figures
    if (dt > 0) {
      // (ROADMAP 19.1: where this frame's cars are seen from - a car far off in fewer points)
      if (this.cars && this.cars.view) this.cars.view(this.camera, this.pipe.size.y || this.renderer.domElement.height);
      // (ROADMAP 19.2: and the people - by their size on the screen, how many triangles their shapes have)
      this.figures.bodies.view(this.camera, this.pipe.size.y || this.renderer.domElement.height);
      // (the things in his hands put first: his right hand is drawn closed round the pencil as they
      // put it in it - round 17, fig.grip)
      this.weapons.updateModels();
      // (riding a bike seen from your own eyes: not your own head in the way)
      if (!this.perf.bench && !(this.hoodCam && player.inVehicle && player.inVehicle.kind === 'bike')) player.draw(this.camera.position);
      // your headlights on the road ahead at night (ROADMAP 4.3)
      if (!this.classic && player.inVehicle && (player.inVehicle.kind === 'car' || player.inVehicle.kind === 'bike' || player.inVehicle.kind === 'hoverbike') && this.daynight && this.daynight.night > 0.3) {
        const v = player.inVehicle;
        const fx = Math.sin(v.yaw);
        const fz = Math.cos(v.yaw);
        flashLight(v.pos.x + fx * 7, (v.pos.y || 0) + 0.9, v.pos.z + fz * 7, 13, HEADLIGHT, 1.9 * Math.min(1, this.daynight.night));
      }
      this.enemies.draw(this.camera.position);
      this.civilians.draw(this.camera.position);
      if (this.boxing) this.boxing.draw();
      this.farCrowd.draw(this.camera.position);
      this.shopCrowd.draw(this.camera.position);
      if (this.festival) this.festival.draw(fr);
      if (this.prolSet) this.prolSet.draw(fr);
      if (this.artnight) this.artnight.draw(fr);
      if (this.arcade) this.arcade.draw(fr);
      if (this.casino) this.casino.draw(fr);
      if (this.parties) this.parties.draw(fr);
      if (this.arenaGame) this.arenaGame.draw();
      this.streetlife.draw(fr);
      this.mallLife.draw(fr);
      this.workers.draw(fr);
      this.events.draw(fr);
      this.vignettes.draw(fr);
      this.airsketch.render(fr);
      this.traffic.draw(this.camera.position);
      this.fleet.draw(fr);
      this.damage.draw(fr);
      this.garage.draw(fr);
      this.signals.draw(this.camera.position);
      this.vehicles.draw(this.cars);
      if (this.prolSet) this.prolSet.drawCars(this.cars);
      this.cars.end();
      if (this.fuse) this.fuse.draw(fr, dt);
      if (this.mission) this.mission.draw(fr);
      this.drawStuckPencils(fr);
      this.ambient.draw(fr);
      // (the lighthouse's light going round at night: world/mainland/landmarks.js)
      if (this.world.landmarks) drawLandmarks(this.world.landmarks, fr, this.daynight ? this.daynight.night : 0);
      if (this.heli && this.heli.on) {
        this.heli.draw();
        // (its light on the ground, after dark)
        const night = this.daynight ? this.daynight.night : 0;
        if (night > 0.2) flashLight(this.heli.spot.x, this.heli.spot.y + 3, this.heli.spot.z, 11, HELI_LIGHT, 2.2 * night);
      }
      if (this.swim) {
        this.swim.draw();
        this.swim.ripples(fr);
      }
      this.animals.draw(fr);
      this.chute.draw(fr);
      this.pickups.draw(fr);
      if (this.places) this.places.draw(fr);
      if (this.finds) this.finds.draw(fr);
      if (this.money) this.money.draw(fr);
      if (this.knock) this.knock.draw(fr);
      if (this.graffiti) this.graffiti.draw(fr);
      if (this.fire) this.fire.draw(fr);
      this.weather.draw(fr);
      this.impactfx.update(dt);
      this.fx.update(dt, fr);
      fr.end();
    }
    this.focus.copy(player.inVehicle ? player.inVehicle.pos : player.pos);
    if (this.state !== 'title') this.hud.update(dt);
    // (a phone: what the buttons say, worked out every other frame)
    this._promptN = (this._promptN || 0) + 1;
    if (!this.pipe.low || this._promptN % 2 === 0) this.updatePrompts();
    this.audio.tick();
    if (this.soundscape) this.soundscape.update(dt);
    if (this.radio) this.radio.update(dt);
    input.endFrame();
  }

  // the view from the car (V): over the top of the windscreen, the hood below; on a bike, from
  // the rider's eyes. It looks where the car goes unless you look round; the body's pitch and
  // roll move it. (ROADMAP 4.3)
  hoodView(v, dt) {
    const rig = this.camRig;
    if (this.time - this.lastLookInput > 1.2) {
      let d = v.yaw - rig.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      rig.yaw += d * (1 - Math.exp(-6 * dt));
      rig.pitch += (-0.08 - rig.pitch) * (1 - Math.exp(-4 * dt));
    }
    const K = v.kind === 'car' ? KINDS[v.carKind] : null;
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const up = K ? K.glass.R + 0.18 : 1.72;
    const fwd = K ? K.glass.tD * K.len - K.len / 2 + 0.15 : 0.25;
    const cam = this.camera;
    cam.position.set(v.pos.x + fx * fwd, (v.pos.y || 0) + up, v.pos.z + fz * fwd);
    if (rig.shake > 0) {
      rig.shake = Math.max(0, rig.shake - dt * 2.5);
      const s = rig.shake * 0.12;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
    }
    cam.rotation.set(rig.pitch - (v.bodyPitch || 0), rig.yaw + Math.PI, -(v.bodyRoll || 0) * 0.5, 'YXZ');
    const fov = rig.baseFov * (1.08 + Math.min(0.15, (v.speedAbs || 0) / 200));
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * (1 - Math.exp(-6 * dt));
      cam.updateProjectionMatrix();
    }
  }

  handleKeys() {
    const input = this.input;
    const p = this.player;
    if (this.phoneCam) {
      this.phone.camKeys(input);
      return;
    }
    if (this.dialog.open) {
      this.dialog.update();
      return;
    }
    // (the keys are the game's on its sheet: ui/minigame.js)
    if (this.minigames && this.minigames.isOpen) return;
    if (input.wasPressed('Escape')) {
      if (this.album.open) this.album.hide();
      else if (!this.airdraw.open && this.state === 'play') this.pause();
      return;
    }
    if (this.state !== 'play') return;
    // (ROADMAP 11.6, 11.7) Q: the pen out, to draw freehand in the air on the move
    // (ui/freedraw.js) - again, and what is drawn becomes the thing; the album's drawing is T
    if (this.freedraw) {
      // (ROADMAP 28: in a ride the pencil is the parts tray's - game/buildtray.js; the pen that draws straight on the
      // car is in the tray, and stays the pencil's own through the story's drawing lessons)
      if (input.wasPressed('KeyQ')) {
        const T = this.tray;
        // (a phone: the pencil button's own touch has it - a touch the tray, held the quick wheel)
        if (T && T.pencilTaken()) {
          // (nothing more to do with it)
        } else if (T && T.isOpen) T.close();
        else if (T && p.inVehicle && !this.freedraw.isOpen && T.can()) T.open();
        else this.freedraw.toggle();
      }
      if (input.wasPressed('KeyT')) this.freedraw.close();
    }
    if (input.wasPressed('KeyF')) this.takePhoto();
    // (R27: O - the special vision, game/vision.js; on a phone its eye up top)
    if (this.vision && input.wasPressed('KeyO')) this.vision.toggle();
    // (a graffiti on the wall in front of you: ROADMAP 9.3)
    if (this.graffiti && input.wasPressed('KeyG') && !p.inVehicle) this.spray();
    if ((!this.freedraw && input.wasPressed('KeyQ')) || input.wasPressed('KeyT')) this.openDraw();
    if (input.wasPressed('KeyE')) {
      if (p.inVehicle) this.exitVehicle();
      else if (p.mode === 'foot' && !(this.facelab && this.facelab.interact()) && !(this.finds && this.finds.interact()) && !(this.places && this.places.interact()) && !this.events.interact() && !(this.festival && this.festival.interact()) && !(this.artnight && this.artnight.interact()) && !(this.arcade && this.arcade.interact()) && !(this.casino && this.casino.interact()) && !(this.parties && this.parties.interact()) && !(this.fair && this.fair.interact()) && !(this.arenaGame && this.arenaGame.interact()) && !(this.friend && this.friend.interact()) && !(this.crowds && this.crowds.social && this.crowds.social.interact && this.crowds.social.interact()) && !this.streetlife.interact() && !(this.climb && this.climb.interact()) && !(this.gadgets && this.gadgets.interact())) this.tryEnter();
      else if (p.mode === 'swim' && this.swim) this.swim.interact();
    }
    if (input.wasPressed('KeyM')) this.openMap();
    if (input.wasPressed('KeyP')) this.openPhone();
    // the car radio's dial
    if (input.wasPressed('KeyR') && p.inVehicle && p.inVehicle.kind === 'car') this.radio.next();
    // the view from the car, or from behind it (ROADMAP 4.3)
    if (input.wasPressed('KeyV') && !this.classic && p.inVehicle && (p.inVehicle.kind === 'car' || p.inVehicle.kind === 'bike')) {
      this.hoodCam = !this.hoodCam;
      this.hud.toast(this.hoodCam ? tr('מבט מהרכב (V)', 'View from the car (V)') : tr('מבט מאחור (V)', 'View from behind (V)'), 'info', 1.4);
    }
  }

  // ------------------------------------------------------------------ hiding
  updateHidden() {
    const p = this.player;
    if (!this.goalFlags.bar) {
      if (this.barRoom === undefined) {
        const s = (this.world.shops || []).find((sh) => sh.kind === 'bar');
        this.barRoom = s && s.room && s.room.inside ? s.room : null;
      }
      if (this.barRoom && !p.inVehicle && this.barRoom.inside(p.pos.x, p.pos.z, 0)) {
        this.goalFlags.bar = true;
        this.updateGoals();
        this.hud.toast(tr('ברוכים הבאים ל-Neon Bar!', 'Welcome to the Neon Bar!'), 'good', 2.2);
      }
    }
    let spot = null;
    if (!p.inVehicle && p.mode !== 'dead') {
      const hs = this.world.hideSpots;
      for (let i = 0; i < hs.length; i++) {
        const h = hs[i];
        if (!h.gone && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) < h.r) {
          spot = h;
          break;
        }
      }
    }
    let close = false;
    if (spot) {
      const es = this.enemies.list;
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        if (e.alive && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 3.2) close = true;
      }
    }
    const was = p.hidden;
    p.hidden = !!spot && !close;
    p.hideSpot = spot;
    if (p.hidden && !was) {
      if (!this.goalFlags.hidden) {
        this.goalFlags.hidden = true;
        this.updateGoals();
      }
    }
    // show eye markers near the player
    const pp = p.inVehicle ? p.inVehicle.pos : p.pos;
    for (const m of this.fx.marks) {
      if (!m.spot) continue;
      const d = Math.hypot(m.x - pp.x, m.z - pp.z);
      m.visible = d < 32 && d > 1.5 && !m.spot.gone;
      m.y = 2.4 + Math.sin(this.time * 2 + m.x) * 0.1;
      m.alpha = clamp(1 - (d - 20) / 12, 0, 0.85);
    }
  }

  // ------------------------------------------------------------------ photos
  photoTarget() {
    const cam = this.camera;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    let best = null;
    let bestScore = 0;
    for (const b of this.world.billboards) {
      const dx = b.x - cam.position.x;
      const dy = b.y - cam.position.y;
      const dz = b.z - cam.position.z;
      const d = Math.hypot(dx, dy, dz);
      // (ROADMAP 16.6: a phone with a zoom camera from an electronics shop - almost twice as far)
      const zoom = this.player.zoomCam ? 1.8 : 1;
      if (d > 85 * zoom) continue;
      // (a board up on a roof is photographed from up there: ROADMAP 5.1)
      if (b.roof && (cam.position.y < b.top - 1 || d > 30 * zoom)) continue;
      // in view: within ~25 degrees of the centre, more when the board fills the frame
      const cos = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d;
      if (Math.acos(Math.min(1, cos)) > 0.45 + Math.atan2(b.w * 0.5, d) * 0.8) continue;
      const facing = -(dx * b.nx + dz * b.nz) / Math.hypot(dx, dz);
      if (facing < 0.15) continue;
      if (!this.boardVisible(b)) continue;
      const sc = cos * 2 + facing - d / 120;
      if (sc > bestScore) {
        bestScore = sc;
        best = b;
      }
    }
    return best;
  }

  // Some part of the board (centre or an inset corner) is not hidden behind a building.
  boardVisible(b) {
    const c = this.camera.position;
    const col = this.world.collision;
    for (const [u, v] of BOARD_SAMPLES) {
      const dx = b.x + b.rx * b.w * u - c.x;
      const dy = b.y + b.h * v - c.y;
      const dz = b.z + b.rz * b.w * u - c.z;
      const d = Math.hypot(dx, dy, dz);
      if (!col.raycast(c.x, c.y, c.z, dx, dy, dz, d - 0.6, PHOTO_SEE_THROUGH)) return true;
    }
    return false;
  }

  // (R26) the camera's moment: the flash, the shutter, the polaroid flying into the pencil - for a blueprint found in the
  // city (game/finds.js snap)
  snapFx(bp, name) {
    const flash = $('flash');
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on');
    this.audio.play('shutter');
    const pop = $('photo-pop');
    const c = pop.querySelector('canvas');
    const g = c.getContext('2d');
    g.fillStyle = '#f7f4ec';
    g.fillRect(0, 0, c.width, c.height);
    import('./blueprints.js').then(({ drawBlueprint }) => drawBlueprint(g, bp, 0, 0, c.width, c.height, { pad: 0.1, width: 3 }));
    pop.querySelector('.caption').textContent = name || bp.name;
    pop.classList.remove('hidden');
    const pol = pop.querySelector('.polaroid');
    pol.style.animation = 'none';
    void pol.offsetWidth;
    pol.style.animation = '';
    clearTimeout(this.popT);
    this.popT = setTimeout(() => pop.classList.add('hidden'), 2300);
    const btn = $('btn-draw');
    if (this.touch && btn.offsetParent) {
      const r = btn.getBoundingClientRect();
      pol.style.setProperty('--fly-x', `${r.left + r.width / 2 - window.innerWidth / 2}px`);
      pol.style.setProperty('--fly-y', `${r.top + r.height / 2 - window.innerHeight / 2}px`);
    }
    this.nudgeDraw = true;
    this.goalFlags.photo = true;
    this.updateGoals();
  }

  takePhoto() {
    if (this.player.mode !== 'foot' && !this.player.inVehicle) return;
    // (R26) the blueprints are in the city now, not on the old boards: one in reach is photographed; none - where they are
    if (this.finds && this.finds.rules) {
      const T = this.finds.on && this.player.mode === 'foot' ? this.finds.target() : null;
      if (T && !T.wait) this.finds.snap(T.s);
      else if (!T) this.hud.toast(tr('אין פה שרטוט לצלם — השרטוטים מוסתרים בעיר: בסמטאות ועל הגגות', 'No blueprint to photograph here — they are hidden in the city: in the alleys and up on the roofs'), 'info', 2.8);
      return;
    }
    const flash = $('flash');
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on');
    this.audio.play('shutter');
    const b = this.photoTarget();
    if (!b) {
      this.hud.toast(tr('אין פה שרטוט לצלם — כוונו אל שלט שרטוט', 'No blueprint to photograph here — aim at a blueprint sign'), 'info');
      return;
    }
    const bp = BLUEPRINTS[b.id];
    const isNew = this.album.add(b.id);
    // polaroid animation
    const pop = $('photo-pop');
    const c = pop.querySelector('canvas');
    const g = c.getContext('2d');
    g.fillStyle = '#f7f4ec';
    g.fillRect(0, 0, c.width, c.height);
    import('./blueprints.js').then(({ drawBlueprint }) => drawBlueprint(g, bp, 0, 0, c.width, c.height, { pad: 0.1, width: 3 }));
    pop.querySelector('.caption').textContent = bp.name;
    pop.classList.remove('hidden');
    const pol = pop.querySelector('.polaroid');
    pol.style.animation = 'none';
    void pol.offsetWidth;
    pol.style.animation = '';
    clearTimeout(this.popT);
    this.popT = setTimeout(() => pop.classList.add('hidden'), 2300);
    // the polaroid flies into the pencil button (that's where your photos are now)
    const btn = $('btn-draw');
    if (this.touch && btn.offsetParent) {
      const r = btn.getBoundingClientRect();
      pol.style.setProperty('--fly-x', `${r.left + r.width / 2 - window.innerWidth / 2}px`);
      pol.style.setProperty('--fly-y', `${r.top + r.height / 2 - window.innerHeight / 2}px`);
    }
    if (isNew) {
      this.hud.toast(this.touch ? tr(`שרטוט חדש באלבום: ${bp.name}! לחצו על ${this.drawTap} כדי לצייר אותו באוויר`, `New blueprint in the album: ${bp.name}! Tap ${this.drawTap} to draw it in the air`) : tr(`שרטוט חדש באלבום: ${bp.name}! לחצו ${this.drawKey} כדי לצייר`, `New blueprint in the album: ${bp.name}! Press ${this.drawKey} to draw it`), 'good', 3.8);
      if (b.id === 'paint') this.goalFlags.photo = true;
      if (b.id === 'car') this.goalFlags.car = true;
      if (b.id === 'tank' || b.id === 'copter') this.goalFlags.heavy = true;
      this.updateGoals();
    } else this.hud.toast(tr(`${bp.name} כבר באלבום`, `${bp.name} is already in the album`), 'info');
  }

  // ------------------------------------------------------------------ drawing
  // (how the album's drawing is opened, for the words that say so: with the free drawing,
  // ROADMAP 11.6, Q and the pencil open its page and the album is a button on it)
  get drawKey() {
    return this.freedraw ? 'T' : 'Q';
  }

  get drawTap() {
    return this.freedraw ? tr('העיפרון ✏ ואז "שרטוטים"', 'The pencil ✏, then "Blueprints"') : tr('העיפרון ✏', 'The pencil ✏');
  }

  openDraw() {
    const p = this.player;
    if (p.inVehicle) {
      this.hud.toast(tr('צריך לצאת מהרכב כדי לצייר', 'You have to get out of the car to draw'), 'info');
      return;
    }
    // (round 15, game/drawlock.js: a new player's short list is the pen's own - drawn in the air)
    if (this.album.early && this.freedraw && !this.classic) {
      this.freedraw.show();
      return;
    }
    if (p.mode !== 'foot') return;
    if (this.album.size === 0) {
      this.hud.toast(this.touch ? tr('האלבום ריק — קודם מצלמים שלט עם שרטוט (כפתור המצלמה ליד שלט)', 'The album is empty — first photograph a sign with a blueprint (the camera button by a sign)') : tr('האלבום ריק — קודם מצלמים שלט עם שרטוט (F)', 'The album is empty — first photograph a sign with a blueprint (F)'), 'info', 3);
      // (not with ?classic: the album all the same, with where each one is - ROADMAP 9.1)
      if (this.classic) return;
    }
    this.input.releaseLock();
    if (ALL_OPEN) {
      // the whole library is open: pick what to draw
      this.album.show(
        (id, draw) => (draw || this.classic || !this.album.known(id) ? this.beginDrawing(id) : this.quickSummon(id)),
        () => {
          if (!this.touch && this.state === 'play' && !this.airdraw.open) this.input.requestLock();
        },
      );
      return;
    }
    // straight into the air with the newest photo; the arrows on the reference switch photos
    const ids = this.album.ids();
    this.beginDrawing(this.album.has(this.drawPick) ? this.drawPick : ids[ids.length - 1]);
  }

  onAlbumAdd(id) {
    this.drawPick = id;
    this.nudgeDraw = true;
    if (this.touch && !this.drewOnce) {
      const hint = $('draw-hint');
      if (this.freedraw) hint.querySelector('span').textContent = tr('העיפרון ← "שרטוטים": לצייר אותו באוויר!', 'The pencil → "Blueprints": draw it in the air!');
      hint.classList.remove('hidden');
      clearTimeout(this.hintT);
      this.hintT = setTimeout(() => hint.classList.add('hidden'), 9000);
    }
  }

  // (ROADMAP 15.2) a thing you know, made with a touch (ui/freedraw.js quick)
  quickSummon(id) {
    if (this.freedraw) return this.freedraw.quick(id);
    return this.beginDrawing(id);
  }

  beginDrawing(id) {
    const p = this.player;
    if (p.mode !== 'foot' || this.chute.open) return;
    // (ROADMAP 25: what flies waits for the jump, in the car park alone - game/drawlock.js)
    if (carParkHold(this, id)) {
      this.hud.toast(tr('נפתח אחרי הקפיצה מהגג', 'Opens after the jump off the roof'), 'info', 2.4);
      return;
    }
    // (a ladder needs a wall in front of you, a ramp the road, a bridge an edge: said before the
    // ink is spent - ROADMAP 9.2)
    const why = this.gadgets ? this.gadgets.cannot(id) : null;
    if (why) {
      this.hud.toast(why, 'info', 3.2);
      if (!this.touch && this.state === 'play') this.input.requestLock();
      return;
    }
    if (this.gadgets) this.gadgets.rainHint();
    p.mode = 'draw';
    p.vel.set(0, 0, 0);
    this.nudgeDraw = false;
    this.drewOnce = true;
    $('draw-hint').classList.add('hidden');
    // (ROADMAP 15.2: found, not learned yet - the first time is drawn over its lines, the learning)
    this.airdraw.show(id, { learn: !this.classic && this.album.toLearn(id) });
    if (!p.hidden) this.hud.toast(tr('זהירות — לא מוסתרים! האויבים ימשיכו לתקוף', 'Careful — you\'re not hidden! The enemies will keep attacking'), 'bad', 2.2);
  }

  onDrawClosed() {
    if (this.player.mode === 'draw') this.player.mode = 'foot';
  }

  // plan: what the drawing became and where (game/materialize.js), the strokes landed on it
  onDrawingDone(bp, res, strokes, plan = null) {
    const p = this.player;
    if (p.mode === 'draw') p.mode = 'foot';
    // (ROADMAP 15.2) the first time one found is drawn: learned - from now on made with a touch
    // (R26, the owner's word: "drawn once - if the drawing is right - and it is in the library") a poor drawing teaches nothing
    const ok = res.grade !== 'fail';
    const learned = !this.classic && this.album.toLearn(bp.id) && ok;
    this.album.recordGrade(bp.id, res.score, ok);
    if (learned) {
      if (this.tray && this.tray.store && this.tray.store.learned) {
        this.tray.store.learned[`bp:${bp.id}`] = this.tray.store.learned[`bp:${bp.id}`] || { copied: true };
        if (this.tray.save) this.tray.save();
      }
      if (this.finds && this.finds.onLearned) this.finds.onLearned(bp.id);
    }
    if (learned && plan) plan.speed = 0.72;
    const speed = plan && plan.speed ? plan.speed : 1;
    const grade = res.grade;
    const msg = bp.the ? GRADE_THE[grade](bp, AGREE[bp.g || 'm']) : GRADE_TEXT[grade](bp.name);
    // (what the drawing became is said once it is all there, not over the show)
    const said = [];
    const say = (...a) => (plan ? said.push(a) : this.hud.toast(...a));
    const onReal = () => {
      said.forEach((a) => this.hud.toast(...a));
      // (ROADMAP 13.9: the people round it saw your drawing come alive)
      if (this.minds && plan && plan.frame) this.minds.happened('drawn', plan.frame.matrix.elements[12], plan.frame.matrix.elements[14], true);
    };
    say(msg, grade === 'fail' ? 'bad' : grade === 'wonky' ? 'info' : 'good', 3.2);
    if (learned) {
      say(tr(`✦ למדתם לצייר ${bp.the || bp.name}! מעכשיו — ${this.touch ? 'העיפרון ונגיעה בו' : 'Q ונגיעה בו (או המספר שלו)'}: מוכן תוך שנייה`, `✦ You've learned to draw ${bp.the || bp.name}! From now on — ${this.touch ? tr('העיפרון ונגיעה בו', 'the pencil and tap it') : tr('Q ונגיעה בו (או המספר שלו)', 'Q and tap it (or its number)')}: ready in a second`), 'good', 4.2);
      this.audio.play('cheer', 0.7);
    }
    // a thing that flies to the hero once it is real (the plaster, the parachute)
    const toHero = (where, then) => {
      if (!plan || !plan.model) return then();
      const root = plan.model.group;
      root.matrixAutoUpdate = false;
      root.matrix.copy(plan.frame.matrix);
      root.matrixWorldNeedsUpdate = true;
      this.scene.add(root);
      this.materialize.begin({ frame: plan.frame, root, toHero: where, onArrive: then, onReal, speed });
    };
    if (bp.kind === 'heal') {
      toHero('chest', () => {
        // the giant band-aid: every rubbed-out spot fills back in
        const q = { perfect: 1, good: 1, wonky: 0.7, fail: 0.35 }[grade];
        p.hp = Math.min(p.maxHp, Math.max(p.hp, p.maxHp * q));
        if (q >= 1) p.fig.holes.length = 0;
        else p.fig.holes.length = Math.floor(p.fig.holes.length * 0.5);
        this.hud.toast(q >= 1 ? tr('הפלסטר הענק סגר את כל החורים — חיים מלאים!', 'The giant band-aid closed every hole — full health!') : tr('הפלסטר עקום… אבל עזר קצת', 'The band-aid is crooked… but it helped a little'), q >= 1 ? 'good' : 'info', 2.8);
        this.audio.play('cheer');
      });
    } else if (bp.kind === 'gear') {
      toHero('back', () => {
        // the parachute: on your back from now on
        // (ROADMAP 28.3: the Driftfan - a motor with it)
        p.parachute = bp.id === 'paramotor' ? { grade, powered: true } : { grade };
        if (bp.id === 'paramotor') this.hud.toast(this.touch ? tr('יש לכם מצנח ממונע! רצים, קופצים ומחזיקים את כפתור הקפיצה — וממריאים', 'You\'ve got a powered paraglider! Run, jump and hold the jump button — and up you go') : tr('יש לכם מצנח ממונע! רצים, קופצים ומחזיקים רווח — וממריאים', 'You\'ve got a powered paraglider! Run, jump and hold Space — and up you go'), 'good', 4);
        else this.hud.toast(this.touch ? tr('יש לכם מצנח! קפצו מהמסוק בגובה — הוא ייפתח לבד, או לחצו על כפתור הקפיצה', 'You\'ve got a parachute! Jump from the helicopter up high — it opens by itself, or tap the jump button') : tr('יש לכם מצנח! קפצו מהמסוק בגובה — הוא ייפתח לבד, או לחצו רווח', 'You\'ve got a parachute! Jump from the helicopter up high — it opens by itself, or press Space'), 'good', 4);
        this.audio.play('cheer');
      });
    } else if (bp.kind === 'tool' && this.gadgets) {
      // (ROADMAP 9.2) put up where it goes; the umbrella and the key fly into your hands
      const G = this.gadgets;
      if (plan && plan.fizzle) {
        onReal();
        this.hud.toast(plan.fizzle, 'bad', 3.2);
        const O = plan.frame.O;
        this.fx.crumbs(O.x, O.y, O.z, 22, 3);
        this.audio.play('crumble', 0.6);
        G.stats.fizzled++;
      } else if (G.places(bp.id)) {
        if (plan && plan.model) {
          const root = plan.model.group;
          root.matrix.copy(plan.frame.matrix);
          root.matrixWorldNeedsUpdate = true;
          this.scene.add(root);
          this.materialize.begin({ frame: plan.frame, root, onReal, speed });
          G.place(bp.id, grade, plan.spot, root);
        } else {
          const s = G.spot(bp.id);
          if (s.ok) G.build(bp.id, grade, s);
          else this.hud.toast(s.why, 'bad', 3);
        }
      } else toHero('chest', () => G.take(bp.id, grade));
    } else if (bp.kind === 'weapon') {
      const def = WEAPON_DEFS[bp.id];
      const model = plan && plan.model ? plan.model : buildWeaponModel(bp.id, grade, { seed: res.score });
      this.weapons.add(def, grade, model, res.score);
      const slot = this.weapons.current;
      slot.strokes = strokes;
      if (plan) {
        // it hangs in the air where it was drawn, turns real, then flies into the hand
        slot.present = { matrix: plan.frame.matrix.clone(), k: 0 };
        this.materialize.begin({ frame: plan.frame, root: model.group, held: slot, follow: plan.follow, onReal, speed });
      } else slot.popAt = this.time;
      this.hud.updateWeapon();
    } else {
      let v;
      if (plan && plan.vehicle) {
        v = this.vehicles.add(plan.vehicle);
        this.materialize.begin({ frame: plan.frame, root: v.kind === 'car' ? null : v.group, car: v.kind === 'car' ? v : null, vehicle: v, onReal, speed });
        // (ROADMAP 15.2: summoned with a touch - you are in it the moment it is real)
        if (plan.autoEnter) this.autoEnterV = v;
      } else v = this.vehicles.spawn(bp.id, grade, res.score);
      // ("The Streetline" in a sentence: "get into the Streetline")
      const theEn = bp.the ? String(bp.the).replace(/^The /, 'the ') : '';
      const getIn = bp.the ? tr(`לעלות על ${bp.the}`, `${v.kind === 'car' ? 'get into' : 'get on'} ${theEn}`) : tr(`להיכנס ל${bp.name}`, `get into the ${bp.name}`);
      if (!(plan && plan.autoEnter)) say(this.touch ? tr(`לחצו על כפתור הרכב הירוק כדי ${getIn}`, `Tap the green car button to ${getIn}`) : tr(`לחצו E כדי ${getIn}`, `Press E to ${getIn}`), 'info', 3);
      v.strokes = strokes;
      if (bp.id === 'car') this.goalFlags.car = true;
    }
    this.goalFlags.drew = true;
    if (bp.kind === 'weapon') this.goalFlags.bpWeapon = true;
    if (bp.id === 'tank' || bp.id === 'copter') this.goalFlags.heavyDrawn = true;
    this.updateGoals();
    if (!plan) this.fx.crumbs(p.pos.x, p.pos.y + 1, p.pos.z, 16, 3);
    if (!this.touch) setTimeout(() => this.input.requestLock(), 50);
  }

  // ------------------------------------------------------------------ vehicles
  // what E would get you into right now: { kind, target, label }
  enterTarget() {
    const p = this.player;
    // (round 18, the player's word: on the prologue's way to his own car the game lets him into no
    // other - game/prologue/director.js carOnly, mayBoard)
    const pro = this.prologue && this.prologue.carOnly ? this.prologue : null;
    const v = this.vehicles.nearest(p.pos, 3.2);
    if (v && (!pro || pro.mayBoard(v))) return { kind: 'vehicle', target: v, label: v.label || BLUEPRINTS[v.kind].name };
    if (pro) return null;
    const c = this.traffic.nearestDoor(p.pos, 1.7);
    if (c && !c.wrecked) {
      const s = c.spec;
      return { kind: c.parkedCar ? 'parked' : 'carjack', target: c, label: s.police ? tr('ניידת', 'police car') : s.taxi ? tr('מונית', 'taxi') : s.kind === 'van' ? tr('טנדר', 'pickup truck') : tr('מכונית', 'car') };
    }
    return null;
  }

  tryEnter() {
    // (R27: asked again while he is at it - the rest of it at three times the pace)
    if (this.entry) {
      this.entry.rate = 3;
      return;
    }
    const t = this.enterTarget();
    // (intelligence round) nothing to get into: somebody right in front of you - a hello
    if (!t) {
      // (round 18: a car by him he may not take now - the prologue says why)
      const no = this.prologue && this.prologue.notYours ? this.prologue.notYours() : null;
      if (no) {
        this.hud.toast(no, 'info', 2.6);
        return;
      }
      // (round 23: none while the story has him looking for somebody - game/prologue/director.js noHello)
      if (this.voices && this.voices.hello && !(this.prologue && this.prologue.noHello)) this.voices.hello();
      return;
    }
    if (t.kind === 'vehicle') this.enterVehicle(t.target);
    // (round 15, the player's word: into a car as GTA has it - beginEntry)
    else if (t.kind === 'carjack') {
      if (Math.abs(t.target.speed) > 7.5) this.hud.toast(tr('המכונית נוסעת מהר מדי — עמדו מולה כדי שתעצור', 'The car is going too fast — stand in front of it so it stops'), 'info', 2.2);
      else this.beginEntry('carjack', t.target);
    } else this.beginEntry('parked', t.target);
  }

  // (round 15, the player's word) into a car as GTA has it: to its driver's door; a parked one's window
  // smashed and the door opened from inside; one with somebody at the wheel, its door
  // pulled open and the driver dragged out onto the road; in - and a second or so later, away. The car
  // stands still from the start (out of the traffic: game/traffic.js take)
  // (R27, the owner's word: "it isn't really a break-in. It must be more realistic") A parked car, locked: he looks over
  // his shoulders (the first couple of times), turns his side to it and puts his elbow through the driver's window - the
  // glass is there till then, and falls in pieces down the door and onto the road; he leans in through the hole to the
  // catch, the door swings open in his hand (game/vehicles.js drawDoor), he ducks in and it shuts after him; its alarm,
  // if it has one, whoops and flashes its lamps for a few seconds as he drives off. Two seconds and a bit; quicker once he
  // has done it twice; asked again on the way (tryEnter) - at three times the pace. E.T: its beats (s); E.keys: where he
  // stands at each [time, m out from the car's middle line, m behind the seat's line]
  beginEntry(kind, c) {
    const p = this.player;
    if (this.entry || p.mode !== 'foot' || p.inVehicle) return;
    const t = this.traffic.take(c);
    const v = this.vehicles.spawnStock(t.spec, t.pos, t.yaw);
    if (t.dmg && !this.classic) {
      v.dmg = t.dmg;
      this.damage.cars.add(v);
    }
    v.speed = 0;
    const fx = Math.sin(t.yaw);
    const fz = Math.cos(t.yaw);
    // (its left, the driver's side: (fz, -fx))
    const lx = fz;
    const lz = -fx;
    const sx = t.pos.x + fx * DRIVER_SEAT.u;
    const sz = t.pos.z + fz * DRIVER_SEAT.u;
    const quiet = kind === 'parked' && this.gadgets ? this.gadgets.useKey() : false;
    // (something with a door and windows - not a motorbike out of the traffic)
    const D = v.doorFrame ? v.doorFrame() : null;
    const E = { kind, v, t, fx, fz, lx, lz, sx, sz, door: { x: sx + lx * 1.05, z: sz + lz * 1.05 }, from: p.pos.clone(), time: 0, quiet, hit: false, out: false, driver: null, rate: 1, D, T: null, keys: null, clicked: false };
    if (D) {
      // (its windows up and its door shut, as it stood: his own car's side windows are down - game/vehicles.js draw)
      v.winShut = true;
      v.doorK = 0;
      v.doorShut = false;
      // (how far out he stands clear of the door's skin, and behind its back edge while it swings)
      const out = D.xr + 0.36;
      const rear = -DRIVER_SEAT.u + D.zr - 0.34;
      const seat = [D.xr - 0.12, 0.02];
      // (level with the middle of the driver's window)
      const atWin = DRIVER_SEAT.u - (D.zr + (D.zt - D.zr) * 0.42);
      if (kind === 'parked' && !quiet) {
        const n = (this.entryN = (this.entryN || 0) + 1);
        const look = n <= 2 ? 0.46 : 0;
        const k = n <= 2 ? 1 : 0.86;
        const T = { walk: 0.35, wind: 0.35 + look };
        T.hit = T.wind + 0.27 * k;
        T.reach = T.hit + 0.2 * k;
        T.latch = T.reach + 0.38 * k;
        T.open = T.latch + 0.4 * k;
        T.in = T.open + 0.34 * k;
        E.T = T;
        E.look = look > 0;
        E.keys = [[T.walk, out, atWin], [T.hit - 0.08, out + 0.1, atWin], [T.hit, out - 0.16, atWin], [T.reach + 0.12, out - 0.18, atWin + 0.1], [T.latch, out - 0.18, atWin + 0.1], [T.open, out + 0.22, -rear], [T.in, seat[0], seat[1]]];
      } else if (kind === 'carjack') {
        E.T = { walk: 0.35, grab: 0.36, open: 0.62, pull: 0.62, flung: 1.12, in: 1.58 };
        E.keys = [[0.35, out + 0.05, -rear], [1.12, out + 0.1, -rear + 0.05], [1.58, seat[0], seat[1]]];
      } else {
        E.T = { walk: 0.35, grab: 0.36, key: 0.6, open: 0.92, in: 1.24 };
        E.keys = [[0.35, out + 0.05, -rear], [0.92, out + 0.1, -rear + 0.05], [1.24, seat[0], seat[1]]];
      }
    }
    this.entry = E;
  }

  // (R27) the window gone: the crash of it, its pieces down the door and in over the seat, a few of them left on the road
  // for a moment; the car's own side windows are his from here (down); and, under half the time, its alarm
  entrySmash(E, win) {
    const v = E.v;
    v.winShut = false;
    this.audio.play('punch', 0.75);
    this.audio.play('glass', 1);
    this.camRig.addShake(0.13);
    const fxs = this.fx;
    if (fxs && fxs.particles) {
      for (let i = 0; i < 64; i++) {
        if (fxs.particles.length > 420) fxs.particles.shift();
        const r = Math.random();
        // (most of it in, with the blow; the rest down the outside of the door)
        const inw = i % 3 ? 0.6 + Math.random() * 2.2 : -(0.2 + Math.random() * 0.9);
        fxs.particles.push({ x: win.x + E.fx * (Math.random() - 0.5) * 0.62, y: win.y + (Math.random() - 0.5) * 0.36, z: win.z + E.fz * (Math.random() - 0.5) * 0.62, vx: -E.lx * inw + (Math.random() - 0.5) * 1.3, vy: 0.3 + Math.random() * 1.9, vz: -E.lz * inw + (Math.random() - 0.5) * 1.3, life: 0.7 + Math.random() * 1.1, t: 0, len: 0.05 + Math.random() * 0.11, color: r < 0.4 ? [0.85, 0.95, 1] : r < 0.7 ? [0.6, 0.8, 0.9] : [1, 1, 1], seed: Math.random() * 50, spin: Math.random() * 12 });
      }
      if (fxs.sprite) fxs.sprite('fx_impact', win.x, win.y, win.z, { size: 1.0, grow: 0.9, life: 0.22 });
    }
    if (Math.random() < 0.45) {
      // (its whoop and its lamps: game/vehicles.js breakinTick)
      v.alarmT = 5.4;
      v.alarmBeep = 0;
      this.hud.toast(tr('אזעקה! מישהו בטח שמע…', 'Alarm! Somebody must have heard…'), 'bad', 1.8);
      this.enemies.noise(v.pos, 35, 'alarm');
    }
  }

  tickEntry(dt) {
    const E = this.entry;
    if (!E) return;
    const p = this.player;
    const f = p.fig;
    E.time += dt * (E.rate || 1);
    const t = E.time;
    const v = E.v;
    const T = E.T;
    const D = E.D;
    const vy = v.pos.y || 0;
    // (0 before a, 1 after b, eased between)
    const sm = (a, b) => {
      const k = Math.min(1, Math.max(0, (t - a) / Math.max(1e-4, b - a)));
      return k * k * (3 - 2 * k);
    };
    const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    const yawCar = Math.atan2(-E.lx, -E.lz);
    const yawFwd = Math.atan2(E.fx, E.fz);
    const win = this._entW || (this._entW = new THREE.Vector3());
    const hand = this._entH || (this._entH = new THREE.Vector3());
    const hand2 = this._entH2 || (this._entH2 = new THREE.Vector3());
    const pole = this._entP || (this._entP = new THREE.Vector3());
    p.vel.set(0, 0, 0);
    // (the camera round behind him along the car's side: the window, the door and whoever comes out of
    // it in the picture - not the back of his head)
    // (R27: and out into the road a little, looking in at the door - from straight behind, a van's own tail was all of
    // the picture; back behind the car as he gets in, where the driving camera takes it up)
    const ca = D ? 0.62 * (1 - sm(T.in - 0.34, T.in)) : 0;
    this.camRig.yaw = dampAngle(this.camRig.yaw, Math.atan2(E.fx * Math.cos(ca) - E.lx * Math.sin(ca), E.fz * Math.cos(ca) - E.lz * Math.sin(ca)), 6, dt);
    f.reachR = null;
    f.reachL = null;
    f.poleR = null;
    f.punch = -1;
    let done = false;
    if (!D) {
      // (a motorbike: up to it, and on - its rider, if it has one, off it first)
      const k = Math.min(1, t / 0.35);
      const e = k * k * (3 - 2 * k);
      p.pos.x = E.from.x + (E.door.x - E.from.x) * e;
      p.pos.z = E.from.z + (E.door.z - E.from.z) * e;
      p.yaw = yawCar;
      f.yaw = p.yaw;
      f.speed = k < 1 ? 2.2 : 0;
      win.set(E.sx + E.lx * 0.86, vy + 1.18, E.sz + E.lz * 0.86);
      if (E.kind === 'carjack') {
        if (t > 0.35) f.reachL = win;
        this.entryDriver(E, t, 0.5, 1.0, win);
        done = t > 1.5 || (!E.t.driver && t > 0.9);
      } else done = t > 0.7;
    } else {
      // where he stands: from where he was, a beat at a time
      const K = E.keys;
      let i = 0;
      while (i < K.length - 1 && t > K[i][0]) i++;
      const k1 = K[i];
      const t0 = i ? K[i - 1][0] : 0;
      const u = sm(t0, k1[0]);
      const x1 = E.sx + E.lx * k1[1] - E.fx * k1[2];
      const z1 = E.sz + E.lz * k1[1] - E.fz * k1[2];
      const x0 = i ? E.sx + E.lx * K[i - 1][1] - E.fx * K[i - 1][2] : E.from.x;
      const z0 = i ? E.sz + E.lz * K[i - 1][1] - E.fz * K[i - 1][2] : E.from.z;
      const wasX = p.pos.x;
      const wasZ = p.pos.z;
      p.pos.x = x0 + (x1 - x0) * u;
      p.pos.z = z0 + (z1 - z0) * u;
      const going = Math.hypot(p.pos.x - wasX, p.pos.z - wasZ) / Math.max(1e-4, dt);
      f.speed = t < T.walk || t > T.open ? Math.min(2.4, going) : Math.min(1.2, going * 0.6);
      // (the middle of the driver's window, the catch inside the door, the handle outside it)
      v.doorK = 0;
      v.doorPoint((D.xr + D.xt) / 2 - 0.03, (D.yr + D.yt) / 2 - 0.04, D.zr + (D.zt - D.zr) * 0.42, win);
      let yaw = yawCar;
      let crouch = 0;
      let look = null;
      if (E.kind === 'parked' && !E.quiet) {
        // (a look over each shoulder: the street behind him, the street ahead)
        if (E.look && t > T.walk && t < T.wind) {
          const h = (t - T.walk) / (T.wind - T.walk) < 0.5 ? -1 : 1;
          look = hand2.set(p.pos.x + E.fx * 5 * h + E.lx * 2.2, vy + 1.5, p.pos.z + E.fz * 5 * h + E.lz * 2.2);
          crouch = 0.1;
        }
        // (his side to the car, his arm folded, the elbow up and at the glass - and into it)
        const side = sm(T.wind, T.hit - 0.08) * (1 - sm(T.hit + 0.08, T.reach + 0.12));
        yaw = turn(yawCar, yawFwd, side * 0.86);
        if (t > T.wind && t < T.hit + 0.1) {
          const n = f.j.neck;
          hand.set(n.x + E.fx * 0.14 + E.lx * 0.1, n.y - 0.1, n.z + E.fz * 0.14 + E.lz * 0.1);
          f.reachR = hand;
          f.poleR = pole.set(-E.lx, 0.3, -E.lz);
          crouch = 0.12 * side;
        }
        if (!E.hit && t > T.hit) {
          E.hit = true;
          this.entrySmash(E, win);
        }
        // (in through the hole to the catch, his other hand on the sill)
        if (t >= T.hit + 0.1 && t < T.latch + 0.05) {
          const a = sm(T.hit + 0.1, T.reach + 0.16);
          v.doorPoint(D.xr - 0.2 - 0.06 * a, D.yr - 0.02 - 0.16 * a, D.zr + 0.3 + 0.2 * a, hand);
          f.reachR = hand;
          if (t > T.reach) f.reachL = v.doorPoint(D.xr + 0.01, D.yr + 0.02, D.zr + 0.12, hand2);
          look = hand;
          crouch = 0.2 * a;
        }
        if (!E.clicked && t > T.latch - 0.05) {
          E.clicked = true;
          this.audio.play('click', 0.9);
        }
        // (the door swung open in his hand, he a step back out of its way)
        v.doorK = sm(T.latch, T.open);
        if (t >= T.latch + 0.05 && t < T.open + 0.06) {
          f.reachR = v.doorEdge(hand, -0.03);
          yaw = turn(yawCar, yawFwd, 0.35 * sm(T.latch, T.open));
        }
      } else {
        // (his hand on the handle - the drawn key in it - and the door pulled open)
        v.doorK = sm(E.kind === 'carjack' ? 0.42 : T.key, T.open);
        if (t > T.grab && t < T.open + 0.08) f.reachR = v.doorEdge(hand, -0.14);
        if (E.kind !== 'carjack' && !E.clicked && t > T.key) {
          E.clicked = true;
          this.audio.play('click', 0.9);
        }
        if (E.kind === 'carjack') {
          // (and him out of the seat by his collar, onto the road)
          this.entryDriver(E, t, T.pull, T.flung, null);
          if (t > T.open && t < T.flung) f.reachL = v.doorEdge(hand2, -0.02);
          if (!E.t.driver && t > T.open + 0.1 && E.time < T.flung) E.time = T.flung;
        }
      }
      // (in: ducked under the roof, onto the seat)
      if (t > T.open) {
        const a = sm(T.open, T.in);
        yaw = turn(yaw, yawFwd, a);
        crouch = 0.55 * sm(T.open + 0.06, T.in);
      }
      p.yaw = yaw;
      f.yaw = yaw;
      f.crouch = crouch;
      if (look || E.looked) {
        f.lookAt = look;
        E.looked = !!look;
      }
      done = t >= T.in;
    }
    if (!done) return;
    f.reachR = null;
    f.reachL = null;
    f.poleR = null;
    f.punch = -1;
    f.crouch = 0;
    if (E.looked) f.lookAt = null;
    this.entry = null;
    // (his car now: its side windows down, its door swung shut after him - game/vehicles.js)
    v.winShut = false;
    if (v.doorK > 0) v.doorShut = true;
    this.enterVehicle(v);
    // (a second or so to start it before it can go)
    v.holdT = 1.1;
    this.audio.play('roar', 0.8);
    if (E.kind === 'carjack') {
      if (E.t.police) this.onCrime('copcar', E.t.pos.x, E.t.pos.z);
      else this.onCrime('carjack', E.t.pos.x, E.t.pos.z);
    } else {
      if (E.quiet) this.hud.toast(tr('המפתח נכנס, הדלת נפתחת. אף אחד לא חושד', 'The key goes in, the door opens. Nobody suspects a thing'), 'good', 2);
      if (this.onCrime) this.onCrime(E.t.spec && E.t.spec.police && !this.classic ? 'copcar' : E.quiet ? 'quietSteal' : 'steal', E.t.pos.x, E.t.pos.z);
    }
  }

  // (round 15) whoever is at the wheel: out of the seat by his collar between t0 and t1, and flung down onto the road
  entryDriver(E, t, t0, t1, hold) {
    const f = this.player.fig;
    const d = E.t.driver;
    if (t > t0 && !E.driver && d) {
      if (d.fig) d.fig.dispose();
      E.driver = this.civilians.spawnAt(E.sx + E.lx * 0.45, E.sz + E.lz * 0.45, d.look);
      if (E.driver) E.driver.yaw = Math.atan2(E.lx, E.lz);
    }
    const c = E.driver;
    if (!c || E.out) return;
    const u = Math.min(1, Math.max(0, (t - t0) / Math.max(1e-4, t1 - t0)));
    c.pos.x = E.sx + E.lx * (0.45 + 1.4 * u) + E.fx * 0.4 * u;
    c.pos.z = E.sz + E.lz * (0.45 + 1.4 * u) + E.fz * 0.4 * u;
    c.vel.set(0, 0, 0);
    if (c.fig && c.fig.j && c.fig.j.neck) f.reachR = c.fig.j.neck;
    if (u >= 1) {
      // (flung down onto the road)
      E.out = true;
      f.reachR = null;
      this.audio.play('punch', 0.7);
      if (this.civilians.struck) this.civilians.struck(c, { dmg: 0, push: 3.2, down: true }, new THREE.Vector3(E.lx, 0, E.lz), 1);
      const lines = ['Hey!! My car!', 'Help! Thief!', 'Okay, okay!', 'Take it! Take it!'];
      if (this.bubbles) this.bubbles.say(c, lines[Math.floor(Math.random() * lines.length)], 'alarm');
    }
  }

  // pull the driver out of a car in traffic and drive off with it
  carjack(c) {
    if (Math.abs(c.speed) > 7.5) {
      this.hud.toast(tr('המכונית נוסעת מהר מדי — עמדו מולה כדי שתעצור', 'The car is going too fast — stand in front of it so it stops'), 'info', 2.2);
      return;
    }
    const t = this.traffic.take(c);
    const v = this.vehicles.spawnStock(t.spec, t.pos, t.yaw);
    // (its dents and all come along: game/damage.js)
    if (t.dmg && !this.classic) {
      v.dmg = t.dmg;
      this.damage.cars.add(v);
    }
    if (t.driver) this.ejectDriver(t.driver, t.pos, t.yaw, true);
    if (t.police) {
      this.onCrime('copcar', t.pos.x, t.pos.z);
      if (t.crew && t.crew.length) {
        const fx = Math.sin(t.yaw);
        const fz = Math.cos(t.yaw);
        t.crew.forEach((m, i) => {
          const side = i === 0 ? 1 : -1;
          if (m.fig) m.fig.dispose();
          this.enemies.spawnOfficer(m.type, t.pos.x + fz * side * 1.9, t.pos.z - fx * side * 1.9, m.look, this.player.pos);
        });
      }
    }
    this.audio.play('punch', 0.6);
    this.enterVehicle(v);
    if (!t.police) this.onCrime('carjack', t.pos.x, t.pos.z);
  }

  // drive off with a car parked at the curb
  stealParked(c) {
    const t = this.traffic.take(c);
    const cx = t.pos.x;
    const cz = t.pos.z;
    const v = this.vehicles.spawnStock(t.spec, t.pos, t.yaw);
    if (t.dmg && !this.classic) {
      v.dmg = t.dmg;
      this.damage.cars.add(v);
    }
    this.enterVehicle(v);
    // (the drawn key: no alarm, and nobody who sees it thinks twice - ROADMAP 9.2)
    const quiet = this.gadgets ? this.gadgets.useKey() : false;
    if (quiet) this.hud.toast(tr('המפתח נכנס, הדלת נפתחת. אף אחד לא חושד', 'The key goes in, the door opens. Nobody suspects a thing'), 'good', 2);
    else if (Math.random() < 0.45) {
      this.audio.play('alarm', 0.7);
      this.hud.toast(tr('אזעקה! מישהו בטח שמע…', 'Alarm! Somebody must have heard…'), 'bad', 1.8);
      this.enemies.noise(v.pos, 35, 'alarm');
    }
    // (one of the police station's own cars: ROADMAP 6.3)
    if (this.onCrime) this.onCrime(t.spec && t.spec.police && !this.classic ? 'copcar' : quiet ? 'quietSteal' : 'steal', cx, cz);
  }

  // the driver gets out on the left: runs off screaming, or (sometimes) wants the car back
  ejectDriver(d, pos, yaw, pulled) {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = -fz;
    const rz = fx;
    const x = pos.x + fx * DRIVER_SEAT.u - rx * 1.7;
    const z = pos.z + fz * DRIVER_SEAT.u - rz * 1.7;
    if (d.fig) d.fig.dispose();
    if (pulled && Math.random() < 0.3) {
      this.enemies.spawnAngry(x, z, d.look);
    } else {
      const c = this.civilians.spawnAt(x, z, d.look);
      c.panicT = 9;
      c.fearX = pos.x;
      c.fearZ = pos.z;
      const lines = pulled ? ['Take it! Take it!', 'Help!! Thief!', 'Not my taxi!', 'Okay, okay!'] : ['Aaah!', 'What the...', 'My car!!'];
      this.bubbles.say(c, lines[Math.floor(Math.random() * lines.length)], 'alarm');
    }
  }

  enterVehicle(v) {
    const p = this.player;
    p.inVehicle = v;
    p.mode = 'vehicle';
    v.driver = p;
    p.fig.setVisible(!!v.seat);
    this.camRig.yaw = v.yaw;
    this.goalFlags.drove = true;
    this.updateGoals();
    this.audio.play('click');
    // (ROADMAP 11.8: one drawn to take off, to jump on its spring, to dive)
    $('btn-up').classList.toggle('hidden', !(v.flies || v.canLift || v.spring || v.dive));
    $('btn-down').classList.toggle('hidden', !(v.flies || v.canLift || v.dive));
    $('btn-radio').classList.toggle('hidden', v.kind !== 'car' || !!(this.radio && this.radio.disabled));
    $('btn-view').classList.toggle('hidden', this.classic || (v.kind !== 'car' && v.kind !== 'bike'));
    // (the first time: the view from the car, the handbrake)
    // (one drawn freehand: how it goes, the first time - ROADMAP 11.6)
    if (v.drawn && this.freedraw) this.freedraw.onEnter(v);
    else if (!this.classic && !this.touch && !this.driveHint && (v.kind === 'car' || v.kind === 'bike')) {
      this.driveHint = true;
      this.hud.toast(tr('V — מבט מהרכב · רווח — בלם יד', 'V — view from the car · Space — handbrake'), 'info', 3.2);
    } else if (!this.classic && this.touch && !this.driveHint && this.settings.get('touchDrive') !== 'stick') {
      // (a phone: the driving buttons, and where the stick is for whoever misses it)
      this.driveHint = true;
      this.hud.toast(tr('נוהגים בכפתורים: החיצים משמאל, גז ובלם מימין · ג׳ויסטיק — בהגדרות', 'Driving with buttons: arrows on the left, gas and brake on the right · joystick — in the settings'), 'info', 4);
    }
  }

  exitVehicle(force = false) {
    const p = this.player;
    const v = p.inVehicle;
    if (!v) return;
    // (ROADMAP 29.5: the ride he came in - a part found on foot goes onto it, game/finds.js)
    p.lastVehicle = v;
    // (ROADMAP 4.8) out of a boat: onto the promenade or the pier, if one is a step away
    let shore = null;
    if (v.kind === 'boat' && !v.dead) {
      shore = shoreNear(v);
      // (far from the shore: with swimming, ROADMAP 5.2, you jump in)
      if (!shore && !force && !this.swim) {
        this.hud.toast(tr('אין לאן לרדת כאן — שוטים לטיילת או למזח', 'Nowhere to land here — fly to the boardwalk or the pier'), 'info', 2.2);
        return;
      }
    }
    v.driver = null;
    // (left in one of your bays at the station: kept, game/garage.js)
    this.garage.onExit(v);
    p.inVehicle = null;
    p.mode = 'foot';
    p.fig.setVisible(true);
    p.fig.reachR = null;
    // (the gun back in from the window: ROADMAP 4.7)
    if (p.fig.shootOut) {
      p.fig.shootOut = false;
      p.fig.reachL = null;
      p.fig.aimYaw = 0;
    }
    // step out on the left side (or wherever there is room)
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const cands = [[fz, -fx], [-fz, fx], [-fx, -fz], [fx, fz]];
    let placed = false;
    for (const [sx, sz] of cands) {
      const d = v.halfWid + 1.2;
      const x = v.pos.x + sx * d;
      const z = v.pos.z + sz * d;
      // (ROADMAP 28.3: a helicopter down on a roof - out onto the roof beside it, not over its edge)
      if (v.onRoof) {
        if (!this.world.collision.pointInside(x, v.onRoof + 1, z, 0.4) && this.world.collision.pointInside(x, v.onRoof - 0.4, z, 0)) {
          p.pos.set(x, v.onRoof, z);
          placed = true;
          break;
        }
        continue;
      }
      if (!this.world.collision.pointInside(x, 1, z, 0.4)) {
        p.pos.set(x, Math.max(0, v.flies ? v.pos.y : 0), z);
        placed = true;
        break;
      }
    }
    if (!placed) p.pos.set(v.pos.x, v.pos.y + (v.onRoof ? 0.1 : 2), v.pos.z);
    if (shore) p.pos.set(shore.x, shore.y, shore.z);
    // (off the saddle: the legs walk again)
    p.fig.ride = 0;
    p.vel.set(0, 0, 0);
    if (v.flies && v.alt > 3 && !v.onRoof) {
      p.vel.y = 0;
      // out of the helicopter high over the city
      if (v.alt > 9) this.hud.toast(p.parachute ? tr('קופצים! המצנח ייפתח בעוד רגע', 'Jumping! The parachute will open in a moment') : tr('קפצתם בלי מצנח! (יש שלט של מצנח ליד המסוק)', 'You jumped without a parachute! (There\'s a parachute sign by the helicopter)'), p.parachute ? 'info' : 'bad', 2.6);
    }
    $('btn-up').classList.add('hidden');
    $('btn-down').classList.add('hidden');
    $('btn-radio').classList.add('hidden');
    $('btn-view').classList.add('hidden');
    $('btn-chute').classList.add('hidden');
    v.chuteBtn = undefined;
    if (!force) this.audio.play('click');
  }

  // ------------------------------------------------------------------ combat helpers
  explosion(x, y, z, radius, damage, owner) {
    this.fx.boom(x, y, z, radius * 0.75);
    // (the shop windows round it break: ROADMAP 8.3)
    if (this.knock) this.knock.blast(x, y, z, radius * 1.3);
    // (and what burns round it catches: ROADMAP 8.4)
    if (this.fire) this.fire.blast(x, z, radius);
    this.audio.play('boom', 0.9);
    const p = this.player;
    const pp = p.inVehicle ? p.inVehicle.pos : p.pos;
    const d = Math.hypot(pp.x - x, pp.z - z);
    this.camRig.addShake(clamp(1.2 - d / 40, 0.1, 1));
    this.enemies.explosion(x, y, z, radius, damage);
    this.civilians.explosion(x, y, z, radius);
    this.eraseBlast(x, y, z, radius, damage);
    this.traffic.explosion(x, z, radius);
    if (d < radius) p.hurt((owner === 'player' ? 0.25 : 1) * damage * 0.35 * (1 - d / radius), x, z);
    // (not with ?classic: close to it on foot, the hero is thrown too, ROADMAP 5.5)
    if (this.ragdolls && d < radius * 0.7 && (p.mode === 'foot' || p.mode === 'rag') && !p.inVehicle) {
      this.ragdolls.blast(p, x, z, 1 - d / radius);
      if (p.mode === 'foot') p.thrown();
    }
    this.enemies.noise(new THREE.Vector3(x, y, z), 60, 'boom');
    this.civilians.panic(new THREE.Vector3(x, y, z), 60, 'blast', { by: owner === 'player' ? 'player' : null });
    this.reactions.note('blast', x, z);
  }

  // the tank's glob of correction fluid bursts: a white splash over everything around, and what
  // it covers is wiped off the page (props crumble, walls open, cars vanish, people are rubbed
  // out where it lands on them)
  whiteOut(x, y, z, radius, damage, owner, hit = null) {
    const fx = this.fx;
    const W = [1.15, 1.15, 1.12];
    const gy = groundHeight(x, z) + 0.02;
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.4;
      fx.decal(Math.random() < 0.5 ? 'splat0' : 'splat1', x + Math.cos(a) * r, gy + 0.01 * i, z + Math.sin(a) * r, radius * (1.25 - i * 0.22), W, 0.95, [1, 0, 0], [0, 0, -1]);
    }
    if (hit && hit.nx !== undefined && Math.abs(hit.ny || 0) < 0.7) fx.splatAt(x, y, z, hit.nx, hit.ny, hit.nz, radius * 0.9, W);
    fx.splash(x, y + 0.3, z, 46, radius * 1.3, [1, 1, 0.98]);
    fx.crumbs(x, y + 0.5, z, 24, radius);
    // (ROADMAP 11.43: it goes off big - a white light, white rings racing out over the ground)
    fx.flash(x, y + 0.5, z, radius * 1.4);
    fx.ring(x, gy + 0.13, z, radius * 0.2, radius * 1.6, 0.7, W, 9);
    fx.ring(x, gy + 0.15, z, radius * 0.1, radius * 1.05, 0.9, [0.16, 0.16, 0.2], 4);
    fx.burst(x, y + 0.5, z, 14, radius * 5, W, 1);
    this.audio.play('splat', 1);
    this.audio.play('boom', 0.45);
    const p = this.player;
    const pp = p.inVehicle ? p.inVehicle.pos : p.pos;
    const d = Math.hypot(pp.x - x, pp.z - z);
    this.camRig.addShake(clamp(0.8 - d / 50, 0.05, 0.6));
    this.enemies.explosion(x, y, z, radius, damage);
    this.civilians.explosion(x, y, z, radius);
    this.eraseBlast(x, y, z, radius * 1.15, damage * 1.2);
    this.traffic.whiteOut(x, y, z, radius + 1.5, damage * 1.3);
    if (d < radius * 0.6 && !p.inVehicle) p.hurt((owner === 'player' ? 0.15 : 0.8) * damage * 0.3 * (1 - d / radius), x, z);
    this.enemies.noise(new THREE.Vector3(x, y, z), 60, 'boom');
    this.civilians.panic(new THREE.Vector3(x, y, z), 60, 'blast', { by: owner === 'player' ? 'player' : null });
    this.reactions.note('blast', x, z);
    if (this.onCrime) this.onCrime('vandal', x, z);
  }

  // ------------------------------------------------------------------ rubbing out the world
  // A spot of the drawing at (x, y, z) is rubbed back to blank paper; a prop hit there loses
  // ink and crumbles away when it runs out.
  // (the eraser given to him later - by the story, when it comes to it)
  unlockErase() {
    if (this.canErase) return;
    this.canErase = true;
    if (this.weapons) this.hud.updateWeapon();
  }

  eraseWorld(x, y, z, r, rub, box, hit) {
    // (nothing rubbed out while he only draws: canErase)
    if (!this.canErase) return;
    const objs = this.world.objects;
    const o = box ? objs.ofBox(box) : null;
    if (o) {
      if (objs.rub(o, rub)) this.onPropErased(o);
    } else if (box && box.tag === 'bound') return;
    // sit the spot a little inside the surface so the rim wraps around corners
    const k = hit && hit.nx !== undefined ? 0.12 : 0;
    const spot = objs.addSpot(x - (hit ? hit.nx || 0 : 0) * k, y - (hit ? hit.ny || 0 : 0) * k, z - (hit ? hit.nz || 0 : 0) * k, r);
    this.fx.crumbs(x, y, z, 10, 2.4);
    // a wall with a room behind it: rubbed through far enough, you can step inside
    if (box && box.tag === 'roomwall' && spot && openWall(this.world.collision, this.world.nav, box, spot)) {
      if (!this.wallTip) {
        this.wallTip = true;
        this.hud.toast(tr('מחקת חור בקיר — אפשר להיכנס פנימה!', 'You erased a hole in the wall — you can go in!'), 'good', 2.6);
      }
      this.audio.play('crumble', 0.7);
    }
  }

  onPropErased(o) {
    const cx = (o.x0 + o.x1) / 2;
    const cz = (o.z0 + o.z1) / 2;
    this.fx.crumbs(cx, Math.min(2, o.y1 * 0.5), cz, 40, 3.6);
    this.fx.smoke(cx, Math.min(2, o.y1 * 0.5), cz, 1.6);
    this.audio.play('crumble', 1);
    if (this.onCrime) this.onCrime('vandal', cx, cz);
  }

  // big rub: everything in the radius loses ink, the middle is wiped to paper
  eraseBlast(x, y, z, radius, power) {
    if (!this.canErase) return;
    const objs = this.world.objects;
    for (const o of objs.within(x, z, radius, this._objs || (this._objs = []))) {
      const d = Math.hypot((o.x0 + o.x1) / 2 - x, (o.z0 + o.z1) / 2 - z);
      if (objs.rub(o, power * (1.2 - Math.min(1, d / radius)))) this.onPropErased(o);
    }
    const spot = objs.addSpot(x, y, z, radius * 0.55);
    // a blast against the front of a house blows a doorway into it
    if (spot) {
      const col = this.world.collision;
      const walls = [];
      col.forEachIn(x - spot.r, z - spot.r, x + spot.r, z + spot.r, (b) => {
        if (b.tag === 'roomwall') walls.push(b);
      });
      for (const b of walls) openWall(col, this.world.nav, b, spot);
    }
  }

  playerSegmentHit(ox, oy, oz, dx, dy, dz, maxT) {
    const p = this.player;
    if (p.mode === 'dead') return null;
    const len2 = dx * dx + dz * dz;
    if (p.inVehicle) {
      const v = p.inVehicle;
      // (a car's own shape takes the shots: game/traffic.js segmentHit, ROADMAP 4.7)
      if (!this.classic && v.kind === 'car') return null;
      let t = len2 > 1e-8 ? ((v.pos.x - ox) * dx + (v.pos.z - oz) * dz) / len2 : 0;
      t = clamp(t, 0, maxT);
      const hx = ox + dx * t - v.pos.x;
      const hz = oz + dz * t - v.pos.z;
      const hy = oy + dy * t - v.pos.y;
      if (Math.hypot(hx, hz) < v.radius && hy > -0.5 && hy < v.heightM + 0.5) return { t };
      return null;
    }
    let t = len2 > 1e-8 ? ((p.pos.x - ox) * dx + (p.pos.z - oz) * dz) / len2 : 0;
    t = clamp(t, 0, maxT);
    const hx = ox + dx * t - p.pos.x;
    const hz = oz + dz * t - p.pos.z;
    const hy = oy + dy * t - p.pos.y;
    const h = p.mode === 'draw' ? 1.1 : 1.85;
    if (Math.hypot(hx, hz) < 0.45 && hy > 0 && hy < h) return { t };
    return null;
  }

  stuckPencil(x, y, z, dx, dy, dz) {
    this.stuck.push({ x, y, z, dx, dy, dz, seed: Math.random() * 100 });
    if (this.stuck.length > 40) this.stuck.shift();
  }

  drawStuckPencils(fr) {
    for (const s of this.stuck) {
      const L = 0.5;
      // eraser end in the wall, pencil sticking out
      fr.lineXYZ(s.x, s.y, s.z, s.x - s.dx * L, s.y - s.dy * L, s.z - s.dz * L, [0.86, 0.72, 0.3], 5, s.seed, 1, 0.01, 0);
      fr.lineXYZ(s.x - s.dx * L, s.y - s.dy * L, s.z - s.dz * L, s.x - s.dx * (L + 0.1), s.y - s.dy * (L + 0.1), s.z - s.dz * (L + 0.1), [0.2, 0.2, 0.24], 3, s.seed + 1, 1, 0.01, 0);
    }
  }

  // ------------------------------------------------------------------ prompts & goals
  updatePrompts() {
    // (v5, ROADMAP 18: while the prologue's film is shown, no prompts; in the player's own time in it
    // they are there as everywhere - what E does at a shop's counter, the phone's car button and
    // pedals: without them there was no getting out of the car on a phone, ROADMAP 18.9 round 9)
    const pro = this.prologue && this.prologue.active ? this.prologue : null;
    if (pro && (pro.locked || pro.holdCam)) {
      this.hud.setPrompt('');
      return;
    }
    if (this.state !== 'play') {
      this.hud.setPrompt('');
      return;
    }
    const p = this.player;
    let prompt = '';
    let photo = false;
    let enter = false;
    let enterDraw = false;
    // (on a phone the buttons are on the screen; with a gamepad the prompt says which to press)
    const touch = this.touch && !this.pad.active;
    if (p.inVehicle) {
      // (round 11: in the prologue's chase the car is not to be got out of - nothing offered)
      // (round 20: down on the ground after the flight, its button is there - on a phone too)
      const held = !!(this.prologue && this.prologue.active && (this.prologue.sceneN || 0) >= 5 && !this.prologue.canOut);
      enter = !held;
      prompt = touch || held ? '' : p.inVehicle.kind === 'copter' ? tr('רווח/C — למעלה/למטה · קליק — מטוסי נייר · E — לצאת', 'Space/C — up/down · click — paper planes · E — get out') : p.inVehicle.kind === 'tank' ? tr('קליק — ירי · E — לצאת', 'Click — fire · E — get out') : tr('E — לצאת', 'E — get out');
      // (ROADMAP 4.8: the plane's controls; out of a boat only by the shore; the bicycle's bell)
      const pv = p.inVehicle;
      if (!touch && pv.kind === 'plane') prompt = pv.flying ? tr('W/S — מצערת · A/D — הטיה · רווח/C — האף למעלה/למטה · E — לקפוץ', 'W/S — throttle · A/D — bank · Space/C — nose up/down · E — jump out') : tr('W — מצערת (מסלול ישר!) · במהירות: רווח להמראה · E — לצאת', 'W — throttle (straight runway!) · at speed: Space to take off · E — get out');
      else if (!touch && pv.kind === 'boat') prompt = pv.dive ? tr('C — לצלול · רווח — לעלות · E — לצאת (ליד החוף)', 'C — dive · Space — surface · E — get out (near the shore)') : tr('E — לצאת (ליד החוף או המזח)', 'E — get out (near the shore or the pier)');
      else if (!touch && pv.kind === 'balloon') prompt = tr('רווח — המבער (למעלה) · C — למטה · WASD — להטות · E — לצאת', 'Space — the burner (up) · C — down · WASD — tilt · E — get out');
      else if (!touch && pv.model === 'bicycle') prompt = tr('H — פעמון · E — לצאת', 'H — bell · E — get out');
      // (ROADMAP 29.5: the hover bike's hop)
      else if (!touch && pv.kind === 'hoverbike') prompt = tr('רווח — קפיצה קטנה · E — לצאת', 'Space — a little hop · E — get out');
      // (ROADMAP 11.8: one drawn to go more than one way, a gun on it, a spring under it)
      if (!touch && pv.drawn) {
        const more = [];
        if (pv.canLift && (pv.kind === 'bike' || pv.kind === 'boat')) more.push(pv.modes.plane && !pv.modes.copter && !pv.modes.balloon ? tr('במהירות: רווח — המראה', 'At speed: Space — take off') : tr('רווח — המראה', 'Space — take off'));
        else if (pv.canLift && pv.kind === 'copter') more.push(tr('C למטה עד הסוף — נחיתה', 'C all the way down — land'));
        if (pv.spring && !pv.canLift && pv.kind === 'bike') more.push(tr('רווח — קפיצה', 'Space — jump'));
        if (pv.turret) more.push(pv.gunType === 'mg' ? tr('קליק — מקלע', 'Click — machine gun') : tr('קליק — תותח', 'Click — cannon'));
        if (more.length && pv.kind === 'copter') more.unshift(tr('רווח/C — למעלה/למטה', 'Space/C — up/down'));
        if (more.length && pv.kind !== 'plane' && pv.kind !== 'balloon') prompt = tr(`${more.join(' · ')} · E — לצאת`, `${more.join(' · ')} · E — get out`);
      }
      // (a gun in hand: out of the window, ROADMAP 4.7)
      if (!touch && !this.classic && (pv.kind === 'car' || pv.kind === 'bike' || pv.kind === 'hoverbike') && !pv.turret && this.weapons.current.def.kind === 'gun') prompt = tr('קליק — ירי מהחלון · E — לצאת', 'Click — shoot from the window · E — get out');
      // (at the service station: what stopping here does, game/garage.js)
      const gp = this.garage.prompt();
      if (gp) prompt = gp;
    } else if (p.mode === 'foot' && this.facelab && (this.facelab.target() || (this.facelab.viewing && this.facelab.visit))) {
      // (ROADMAP 14.1: Sal, come over to be looked at close - game/facelab.js)
      enter = true;
      const ft = this.facelab.target();
      const label = ft ? ft.label : tr('E — חזרה למשחק', 'E — back to the game');
      prompt = touch ? label.replace('E — ', '') : label;
    } else if (p.mode === 'foot' && this.finds && this.finds.target()) {
      // (R26, the owner's word: a blueprint found in the city is photographed - F or the camera button, game/finds.js)
      const ft = this.finds.target();
      if (ft.photo) photo = true;
      // (R29: and drawn right there - the enter button on a phone, E on a computer: game/finds.js drawHere)
      if (ft.draw) {
        enter = true;
        enterDraw = true;
      }
      prompt = ft.label;
    } else if (p.mode === 'foot' && this.places && this.places.target()) {
      // (ROADMAP 29.5: the boxing gym's ring, the coach's mitts, the bags - game/placegym.js)
      enter = true;
      const gt = this.places.target();
      prompt = touch ? gt.label.replace('E — ', '') : gt.label;
    } else if (p.mode === 'foot' && this.events.prompt()) {
      // somebody near you needs a hand (game/events.js)
      enter = true;
      prompt = touch ? this.events.prompt() : `E — ${this.events.prompt()}`;
    } else if (p.mode === 'foot' && this.festival && this.festival.target()) {
      // (at the festival on the water: the dance floor, the trucks - game/festival.js)
      enter = true;
      const ft = this.festival.target();
      prompt = touch ? ft.label.replace('E — ', '') : ft.label;
    } else if (p.mode === 'foot' && this.artnight && this.artnight.target()) {
      // (Art Night in Paintwood's Walls: the Draw-Off, the easels, the stalls - game/artnight.js)
      enter = true;
      const at = this.artnight.target();
      prompt = touch ? at.label.replace('E — ', '') : at.label;
    } else if (p.mode === 'foot' && this.arcade && this.arcade.target()) {
      // (INK ARCADE: the cabinets, the racers, the tables, the claws, the counters - game/arcade.js)
      enter = true;
      const at = this.arcade.target();
      prompt = touch ? at.label.replace('E — ', '') : at.label;
    } else if (p.mode === 'foot' && this.casino && this.casino.target()) {
      // (PALACE OF INK: the slots, the tables, the cage, the bar, the VIP rope - game/casino.js)
      enter = true;
      const ct = this.casino.target();
      prompt = touch ? ct.label.replace('E — ', '') : ct.label;
    } else if (p.mode === 'foot' && this.parties && this.parties.target()) {
      // (the parties: the dance floor, the DJ, the bottles - game/parties.js)
      enter = true;
      const pt = this.parties.target();
      prompt = touch ? pt.label.replace('E — ', '') : pt.label;
    } else if (p.mode === 'foot' && this.fair && this.fair.target()) {
      // (a ride on the pier: game/fairground.js)
      enter = true;
      const rt = this.fair.target();
      prompt = touch ? rt.label.replace('E — ', '') : rt.label;
    } else if (p.mode === 'foot' && this.arenaGame && this.arenaGame.target()) {
      // (a seat at the edge of the court: game/arenagame.js)
      enter = true;
      const at = this.arenaGame.target();
      prompt = touch ? at.label.replace('E — ', '') : at.label;
    } else if (p.mode === 'foot' && this.friend && this.friend.target()) {
      // (the friend you drew, beside you: game/friend.js)
      enter = true;
      const ft = this.friend.target();
      prompt = touch ? ft.label.replace('E — ', '') : ft.label;
    } else if (p.mode === 'foot' && this.crowds && this.crowds.social && this.crowds.social.target && this.crowds.social.target()) {
      // (intelligence round) a coin for the street musician (game/streetsocial.js)
      enter = true;
      const bt = this.crowds.social.target();
      prompt = touch ? bt.label.replace('E — ', '') : bt.label;
    } else if (p.mode === 'foot' && this.streetlife.target()) {
      const sh = this.streetlife.target();
      enter = sh.shop.open;
      prompt = touch ? sh.label.replace('E — ', '') : sh.label;
    } else if (p.mode === 'climb') {
      // (on a fire escape, up a ladder: ROADMAP 5.1)
      prompt = (this.climb && this.climb.prompt) || '';
    } else if (p.mode === 'swim' && this.swim) {
      // (in the bay: ROADMAP 5.2)
      prompt = this.swim.prompt || '';
      enter = !!(this.swim.boat() || this.swim.shore());
    } else if (p.mode === 'foot' && this.climb && this.climb.target()) {
      const ct = this.climb.target();
      enter = true;
      prompt = touch ? ct.label : `E — ${ct.label}`;
    } else if (p.mode === 'foot' && this.gadgets && this.gadgets.target()) {
      // (a shop shut for the night, the drawn key in your pocket; its till: ROADMAP 9.2)
      enter = true;
      const gt = this.gadgets.target();
      prompt = touch ? gt.label : `E — ${gt.label}`;
    } else if (p.mode === 'foot') {
      const et = this.enterTarget();
      const notYours = !et && this.prologue && this.prologue.notYours ? this.prologue.notYours() : null;
      if (notYours) prompt = notYours;
      else if (et) {
        enter = true;
        const verb = et.kind === 'carjack' ? tr('לחטוף את ה', 'hijack the ') : et.kind === 'parked' ? (this.gadgets && this.gadgets.key ? tr('לפתוח במפתח את ה', 'unlock the ') : tr('לגנוב את ה', 'steal the ')) : tr('להיכנס ל', 'get into the ');
        // (onto the new rides, ROADMAP 4.8: you get on them)
        // (one drawn freehand: by its own name, ROADMAP 11.6)
        const on = et.kind === 'vehicle' && et.target.drawn ? tr(`ה${et.target.label}`, `the ${et.target.label}`) : et.kind === 'vehicle' && et.target.model && BLUEPRINTS[et.target.model] ? BLUEPRINTS[et.target.model].the : null;
        prompt = touch ? '' : on ? tr(`E — לעלות על ${on}`, `E — get on ${on}`) : `E — ${verb}${et.label}`;
      } else if (!(this.prologue && this.prologue.noHello) && this.voices && this.voices.helloTarget && this.voices.helloTarget()) {
        // (intelligence round) somebody right in front of you: E to say hello (game/voices.js hello)
        enter = true;
        prompt = touch ? tr('להגיד שלום', 'Say hello') : tr('E — להגיד שלום', 'E — say hello');
      } else {
        // (ROADMAP 29.5: while drawings are found in the city, the boards are not photographed for them)
        const b = this.finds && this.finds.on ? null : this.photoTarget();
        if (b) {
          photo = true;
          prompt = this.album.has(b.id) ? tr(`${BLUEPRINTS[b.id].name} כבר באלבום`, `${BLUEPRINTS[b.id].name} is already in the album`) : touch ? tr('לצלם את השרטוט', 'Photograph the blueprint') : tr('F — לצלם את השרטוט', 'F — photograph the blueprint');
        } else if (p.hidden && this.album.size) {
          prompt = touch ? tr('מוסתרים — זה הזמן לצייר', 'Hidden — now\'s the time to draw') : tr(`מוסתרים — ${this.drawKey} כדי לצייר`, `Hidden — ${this.drawKey} to draw`);
        } else if (p.crouched) {
          // (down low: behind cover, or sneaking - ROADMAP 5.3)
          if (p.coverBox) prompt = touch ? tr('במחסה — כוונו כדי להתרומם ולירות', 'In cover — aim to rise and shoot') : tr('במחסה · קליק ימני — להתרומם ולירות · C — לקום', 'In cover · right-click — rise and shoot · C — stand up');
          else prompt = touch ? tr('כפופים — קשה יותר לראות ולשמוע אתכם', 'Crouching — it\'s harder to see and hear you') : tr('כפופים — קשה יותר לראות ולשמוע אתכם · C — לקום', 'Crouching — it\'s harder to see and hear you · C — stand up');
        } else if (this.climb && this.climb.hint) {
          // (something you could climb, right in front of you: ROADMAP 5.1)
          prompt = this.climb.hint;
        }
      }
    }
    this.hud.setPrompt(prompt, !!p.inVehicle);
    // (not with ?classic, on a phone: ▼ crouches on foot and dives in the water; ▲ comes up)
    if (this.touch && !this.classic) {
      const v = p.inVehicle;
      // (ROADMAP 11.20: a spring, a rotor, a balloon drawn onto the car - ▲ jumps, lifts it)
      const fl = v && (v.flies || v.fuseUp);
      // (at the wheel: the driving buttons instead of the stick, core/input.js - or the stick as it
      // was, if that is what the settings say)
      const btns = !!v && this.settings.get('touchDrive') !== 'stick';
      // (with them the jump button is gone: ▲ does what it did - a spring's jump, a lift off the road,
      // a car on its roof back onto its wheels; and ▲ ▼ take a submarine up and down)
      const lift = btns && !!(v.spaceIsMine || (v.flipped && !v.roofDrive));
      const dive = btns && !!v.dive;
      // (the fists' guard: on foot with the fists out, ROADMAP 5.4)
      const fists = p.mode === 'foot' && !!this.weapons.current.def.bare;
      // (ROADMAP 28.25: a gun out on foot - the aim button, on and off)
      const gunOut = p.mode === 'foot' && (this.weapons.current.def.kind === 'gun' || this.weapons.current.def.kind === 'beam');
      const key = `${p.mode === 'foot'}|${p.mode === 'swim'}|${!!fl}|${fists}|${lift}|${dive}|${gunOut}`;
      if (key !== this.upDownKey) {
        this.upDownKey = key;
        $('btn-down').classList.toggle('hidden', !(p.mode === 'foot' || p.mode === 'swim' || fl || dive));
        $('btn-up').classList.toggle('hidden', !(p.mode === 'swim' || fl || lift || dive));
        $('btn-guard').classList.toggle('hidden', !fists);
        $('btn-aim').classList.toggle('hidden', !gunOut);
        // (the first time a gun is out on a phone: what the button is)
        if (gunOut && this.touch && !this.aimTold) {
          this.aimTold = true;
          this.hud.toast(tr('הכפתור עם המסגרת — כניסה לכוונות ויציאה. גם בלי זה, יורים לאן שהכוונת מצביעה', 'The framed button aims in and out. Without it, shots still go where the crosshair points'), 'info', 4.5);
        }
        if (!fists) this.input.aim = false;
      }
      // the pedals (and the stick away, css/style.css): the handbrake where there are wheels to lock,
      // the turbo where there are jets
      const wheels = btns && (v.kind === 'car' || v.kind === 'bike');
      // (ROADMAP 29.5: the hover bike with a turbo or a jet mounted on it too - it has no wheels to lock)
      const jets = (wheels || (btns && v.kind === 'hoverbike')) && !!v.jets;
      const pk = `${btns}|${wheels}|${jets}`;
      if (pk !== this.pedalKey) {
        this.pedalKey = pk;
        this.input.driveButtons = btns;
        document.body.classList.toggle('drive-btns', btns);
        $('btn-handbrake').classList.toggle('hidden', !wheels);
        $('btn-boost').classList.toggle('hidden', !jets);
      }
    }
    if (this.touch) {
      $('btn-photo').classList.toggle('hidden', !photo);
      // (R27: the camera's button over the aim's - by a page with a gun in hand the aim's stands aside, css/style.css)
      if (!!photo !== this.photoCls) {
        this.photoCls = !!photo;
        document.body.classList.toggle('photo-ready', this.photoCls);
      }
      $('btn-enter').classList.toggle('hidden', !enter);
      // (R29: by a page the enter button is the pencil's - draw it here)
      $('btn-enter').classList.toggle('as-draw', !!enterDraw);
      // the pencil: how many photos you carry, and a wiggle when one is waiting to be drawn
      const n = this.album.size;
      const key = `${n}|${this.nudgeDraw}`;
      if (key !== this.drawBtnKey) {
        this.drawBtnKey = key;
        const btn = $('btn-draw');
        // (the free drawing, ROADMAP 11.6: never empty)
        btn.classList.toggle('empty', n === 0 && !this.freedraw);
        btn.classList.toggle('nudge', this.nudgeDraw && n > 0);
        const badge = btn.querySelector('.badge');
        badge.textContent = n;
        // (the free drawing's pencil: how many blueprints the album has is no matter to it)
        badge.classList.toggle('hidden', n === 0 || !!this.freedraw);
      }
    }
  }

  updateGoals() {
    const f = this.goalFlags;
    // (ROADMAP 11.23: the lab's mission, while it is on)
    const mg = this.mission && this.mission.goals();
    if (mg) {
      this.hud.setGoals(mg);
      return;
    }
    // (ROADMAP 11.6: with the free drawing, drawing comes first; ROADMAP 11.40: from the catalog by
    // the pen - and one drawn just as it is there)
    const all = this.freedraw ? [
      { text: this.touch ? tr('לצייר נשק מהספרייה שבעט — אקדח הצבע, רובה העפרונות... (עיפרון), גם בריצה', 'Draw a weapon from the library in the pen — the paint gun, the pencil rifle... (pencil), even on the run') : tr('לצייר נשק מהספרייה שבעט — אקדח הצבע, רובה העפרונות... (Q), גם בריצה', 'Draw a weapon from the library in the pen — the paint gun, the pencil rifle... (Q), even on the run'), done: f.drew },
      { text: tr('לצייר נשק "מושלם" — בדיוק כמו במקרא, עם כל החלקים', 'Draw a "perfect" weapon — exactly like the guide, with every part'), done: f.perfect },
      { text: tr('להתחבא ליד תא טלפון, פח אשפה או שיח', 'Hide next to a phone booth, a trash can or a bush'), done: f.hidden },
      { text: tr('לקפוץ ל-Neon Bar (בשדרה הראשונה, כמה דלתות צפונה)', 'Drop in at the Neon Bar (on the first avenue, a few doors north)'), done: f.bar },
      { text: tr(`למחוק 5 עבריינים — הם מסתובבים בסמטה מאחורי החנויות (${Math.min(5, f.kills)}/5)`, `Erase 5 crooks — they hang around the alley behind the shops (${Math.min(5, f.kills)}/5)`), done: f.kills >= 5 },
      { text: this.touch ? tr('לצייר רכב מהמקרא (לשונית רכבים) ולנהוג בו', 'Draw a ride from the guide (the rides tab) and drive it') : tr('לצייר רכב מהמקרא (לשונית רכבים, 2) ולנהוג בו (E)', 'Draw a ride from the guide (the rides tab, 2) and drive it (E)'), done: f.drove },
      { text: this.touch ? tr('למצוא שרטוט מוסתר בעיר ולצלם אותו (מצלמה)', 'Find a hidden blueprint in the city and photograph it (camera)') : tr('למצוא שרטוט מוסתר בעיר ולצלם אותו (F)', 'Find a hidden blueprint in the city and photograph it (F)'), done: f.photo },
    ] : [
      { text: this.touch ? tr('לצלם את השרטוט של אקדח הצבע בטיילת, ממול (מצלמה)', 'Photograph the paint gun blueprint on the boardwalk, across the way (camera)') : tr('לצלם את השרטוט של אקדח הצבע בטיילת, ממול (F)', 'Photograph the paint gun blueprint on the boardwalk, across the way (F)'), done: f.photo },
      { text: tr('להתחבא ליד תא טלפון, פח אשפה או שיח', 'Hide next to a phone booth, a trash can or a bush'), done: f.hidden },
      { text: this.touch ? tr('לצייר את אקדח הצבע (עיפרון)', 'Draw the paint gun (pencil)') : tr('לצייר את אקדח הצבע (Q)', 'Draw the paint gun (Q)'), done: f.drew },
      { text: tr('לקפוץ ל-Neon Bar (בשדרה הראשונה, כמה דלתות צפונה)', 'Drop in at the Neon Bar (on the first avenue, a few doors north)'), done: f.bar },
      { text: tr(`למחוק 5 עבריינים — הם מסתובבים בסמטה מאחורי החנויות (${Math.min(5, f.kills)}/5)`, `Erase 5 crooks — they hang around the alley behind the shops (${Math.min(5, f.kills)}/5)`), done: f.kills >= 5 },
      { text: tr('למצוא את שרטוט המכונית בחניה של מוטל הכוכב (מערבה)', 'Find the car blueprint in the Star Motel\'s parking lot (to the west)'), done: f.car },
      { text: this.touch ? tr('לצייר מכונית ולנהוג בה', 'Draw a car and drive it') : tr('לצייר מכונית ולנהוג בה (E)', 'Draw a car and drive it (E)'), done: f.drove },
      { text: tr('להשיג שרטוט טנק (מרכז העיר) או מסוק (בקצה המזח)', 'Get a tank blueprint (downtown) or a helicopter blueprint (at the end of the pier)'), done: f.heavy },
      { text: tr('לצייר טנק או מסוק', 'Draw a tank or a helicopter'), done: f.heavyDrawn },
    ];
    const firstOpen = all.findIndex((g) => !g.done);
    const start = Math.max(0, (firstOpen < 0 ? all.length : firstOpen) - 1);
    this.hud.setGoals(all.slice(start, start + 3));
  }
}

export { GRADE };
