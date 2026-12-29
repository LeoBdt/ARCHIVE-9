import type { Pose } from "@archive-9/game-protocol/protocol";
import { WORLD } from "@archive-9/game-protocol/rules";
import { BoxGeometry, CanvasTexture, CircleGeometry, Color, DirectionalLight, GridHelper, Group, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, Sprite, SpriteMaterial, WebGLRenderer } from "three";

// An empty world to try the network in. The real one replaces this file.

const SHIRTS = ["#6c8cff", "#ff8a5c", "#5cc98a", "#e5c04b", "#c77dff", "#4bc4d6", "#ff7aa8", "#9aa3b2"];

interface Figure {
  group: Group;
  limbs: Mesh[];
  free: () => void;
}

function box(w: number, h: number, d: number, colour: string, x: number, y: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), new MeshLambertMaterial({ color: colour }));
  mesh.position.set(x, y, 0);
  return mesh;
}

/** The name is drawn, never written as HTML. */
function nameplate(name: string) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [512, 64];
  const pen = canvas.getContext("2d");
  if (pen) {
    pen.font = "600 40px system-ui, sans-serif";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.lineWidth = 8;
    pen.strokeStyle = "#0a0a0d";
    pen.strokeText(name, 256, 32, 500);
    pen.fillStyle = "#ffffff";
    pen.fillText(name, 256, 32, 500);
  }
  const map = new CanvasTexture(canvas);
  const material = new SpriteMaterial({ map });
  const sprite = new Sprite(material);
  sprite.scale.set(4, 0.5, 1);
  sprite.position.y = 2.3;
  return { sprite, free: () => { map.dispose(); material.dispose(); } };
}

function figure(id: number, name: string): Figure {
  const shirt = SHIRTS[id % SHIRTS.length] ?? "#9aa3b2";
  const group = new Group();
  const limb = (w: number, h: number, d: number, colour: string, x: number, top: number) => {
    const mesh = box(w, h, d, colour, x, top);
    // It swings from its top.
    mesh.geometry.translate(0, -h / 2, 0);
    return mesh;
  };
  const limbs = [limb(0.2, 0.7, 0.2, "#30364a", -0.12, 0.7), limb(0.2, 0.7, 0.2, "#30364a", 0.12, 0.7), limb(0.15, 0.6, 0.18, shirt, 0.34, 1.3), limb(0.15, 0.6, 0.18, shirt, -0.34, 1.3)];
  const nose = box(0.08, 0.08, 0.1, "#c98d6b", 0, 1.55);
  nose.position.z = 0.24;
  const plate = nameplate(name);
  group.add(...limbs, box(0.5, 0.62, 0.28, shirt, 0, 1.01), box(0.4, 0.4, 0.4, "#e8b796", 0, 1.55), nose, plate.sprite);
  const free = () => {
    plate.free();
    for (const part of group.children) {
      if (!(part instanceof Mesh)) continue;
      const mesh = part as Mesh<BoxGeometry, MeshLambertMaterial>;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  };
  return { group, limbs, free };
}

const STRIDE = { still: 0, walk: 9, run: 14, air: 0 };

export class World3d {
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(50, 1, 0.5, 900);
  readonly #figures = new Map<number, Figure>();
  #yaw = 0;
  #pitch = 0.35;

  constructor(canvas: HTMLCanvasElement) {
    this.#renderer = new WebGLRenderer({ canvas, antialias: true });
    this.#scene.background = new Color("#9fc4e8");
    const ground = new Mesh(new CircleGeometry(WORLD.radius, 64), new MeshLambertMaterial({ color: "#7fae5e" }));
    ground.rotation.x = -Math.PI / 2;
    const grid = new GridHelper(WORLD.radius * 2, 40, "#5d8a43", "#6f9c51");
    grid.position.y = 0.01;
    const sun = new DirectionalLight("#fff4dc", 2);
    sun.position.set(30, 60, 20);
    this.#scene.add(ground, grid, sun, new HemisphereLight("#dcecff", "#6d7f55", 1.6));

    const fit = () => {
      this.#renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.#renderer.setSize(innerWidth, innerHeight, false);
      this.#camera.aspect = innerWidth / innerHeight;
      this.#camera.updateProjectionMatrix();
    };
    addEventListener("resize", fit);
    fit();
    canvas.addEventListener("pointerdown", (event) => {
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!canvas.hasPointerCapture(event.pointerId)) return;
      this.#yaw -= event.movementX * 0.005;
      this.#pitch = Math.min(1.3, Math.max(0.08, this.#pitch + event.movementY * 0.005));
    });
  }

  /** Where the camera looks: what "ahead" means for the keys. */
  get yaw() {
    return this.#yaw;
  }

  add(id: number, name: string): void {
    this.remove(id);
    const one = figure(id, name);
    this.#figures.set(id, one);
    this.#scene.add(one.group);
  }

  remove(id: number): void {
    const one = this.#figures.get(id);
    if (!one) return;
    this.#scene.remove(one.group);
    one.free();
    this.#figures.delete(id);
  }

  clear(): void {
    for (const id of [...this.#figures.keys()]) this.remove(id);
  }

  place(id: number, pose: Pose, seconds: number): void {
    const one = this.#figures.get(id);
    if (!one) return;
    one.group.position.set(pose.x, pose.y, pose.z);
    one.group.rotation.y = pose.heading;
    const swing = pose.motion === "air" ? 0.6 : STRIDE[pose.motion] && Math.sin(seconds * STRIDE[pose.motion]) * 0.7;
    one.limbs.forEach((limb, i) => {
      limb.rotation.x = i === 0 || i === 2 ? swing : -swing;
    });
  }

  render(target: Pose): void {
    const distance = 9;
    const flat = Math.cos(this.#pitch) * distance;
    this.#camera.position.set(target.x + Math.sin(this.#yaw) * flat, target.y + 1.4 + Math.sin(this.#pitch) * distance, target.z + Math.cos(this.#yaw) * flat);
    this.#camera.lookAt(target.x, target.y + 1.4, target.z);
    this.#renderer.render(this.#scene, this.#camera);
  }
}
