// Who decides what the page plays: Admin › Le direct's settings, the address (?son=0, ?musique=0),
// the night, and the viewer's own sound button.
import { ambOn, ambPart, ambStart, ambStop, ambVolume, duck, PART_KEYS } from "./ambience.ts";
import { playEffect, type EffectName } from "./effects.ts";
import { busTo, buses, resume, routed, running, setMaster, soundInit } from "./sound.ts";

export interface SoundSettings {
  music: boolean;
  /** 0..100 */
  musicVolume: number;
  effectsVolume: number;
  parts: Record<string, boolean>;
  nightMute: boolean;
  /** Per effect: whether it makes a sound. Missing means yes. */
  effects: Record<string, boolean>;
}

const params = new URLSearchParams(location.search);
const STORE = "a9-son";

const P = {
  settings: { music: true, musicVolume: 70, effectsVolume: 90, parts: {}, nightMute: true, effects: {} } as SoundSettings,
  /** The address can switch the sound or the music off for this screen. */
  urlSound: params.get("son") !== "0",
  urlMusic: params.get("musique") !== "0",
  /** The viewer's button, remembered in this browser. */
  userOn: readStored(),
  night: false,
  /** The intro has its own music: the ambience waits for it to end. */
  intro: false,
};

function readStored(): boolean {
  try {
    return localStorage.getItem(STORE) !== "0";
  } catch {
    return true;
  }
}

export const soundWanted = () => P.urlSound && P.userOn;
const audible = () => soundWanted() && !(P.night && P.settings.nightMute);
const musicWanted = () => audible() && !P.intro && P.urlMusic && P.settings.music && PART_KEYS.some((k) => P.settings.parts[k] !== false);
const enabledParts = () => PART_KEYS.filter((k) => P.settings.parts[k] !== false);

/** Brings everything in line with the wishes; safe to call often. */
function sync(): void {
  if (!soundInit()) return;
  setMaster(audible());
  const b = buses();
  if (b) {
    busTo(b.sfx, P.settings.effectsVolume / 100, 0.3);
    busTo(b.intro, P.settings.effectsVolume / 100, 0.3);
  }
  if (!running()) return;
  if (musicWanted() && !ambOn()) ambStart(P.settings.musicVolume / 100, enabledParts());
  else if (!musicWanted() && ambOn()) ambStop();
  else if (ambOn()) ambVolume(P.settings.musicVolume / 100);
}

let lastParts = "";
export function applySoundSettings(s: SoundSettings): void {
  P.settings = s;
  const parts = enabledParts().join(",");
  // Other parts: the music starts again with only those.
  if (ambOn() && lastParts && parts !== lastParts) ambStop();
  lastParts = parts;
  sync();
}

export function setNight(night: boolean): void {
  if (P.night === night) return;
  P.night = night;
  sync();
}

export function setIntro(on: boolean): void {
  P.intro = on;
  sync();
}

/** Tries to start the sound; true when the browser lets it play. */
export async function unlock(): Promise<boolean> {
  if (!soundWanted() || !soundInit()) return false;
  const ok = await resume();
  sync();
  return ok;
}

export function toggleSound(): boolean {
  P.userOn = !P.userOn;
  try {
    localStorage.setItem(STORE, P.userOn ? "1" : "0");
  } catch {
    // Remembered for this visit only.
  }
  if (P.userOn) void unlock();
  else sync();
  return P.userOn;
}

/** An event's sound, unless Admin turned it off or the screen is quiet. */
export function effect(name: EffectName, settingKey: string = name): void {
  if (!audible() || !running() || P.settings.effects[settingKey] === false) return;
  playEffect(name, duck);
}

/** One sound of a long scene, played as it goes, under the same switch as its Admin row. */
export function cue(fn: () => void, settingKey: string): void {
  if (!audible() || !running() || P.settings.effects[settingKey] === false) return;
  duck();
  routed(buses()?.sfx ?? null, fn);
}

/** The intro's voices, on their own bus. */
export function introVoices(fn: () => void): void {
  if (!audible() || !running()) return;
  routed(buses()?.intro ?? null, fn);
}

/** What it plays right now, for Admin's list of screens. */
export const playing = () => ({ sound: audible() && running(), music: running() && musicWanted() ? ambPart() : null });

export const blocked = () => soundWanted() && soundInit() && !running();
