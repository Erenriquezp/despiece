// Controller integration only: DOM/WebGL/drive are test doubles, not browser validation.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule, createContext } from 'node:vm';
import * as THREE from 'three';

const root = new URL('../../', import.meta.url);
const html = await readFile(new URL('transmision.html', root), 'utf8');

class Element {
  constructor() {
    this.children = [];
    this.hidden = false;
    this.disabled = false;
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.classes = new Set();
    this.clientWidth = 900;
    this.clientHeight = 600;
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      toggle: (name, enabled) => (enabled ? this.classes.add(name) : this.classes.delete(name)),
      contains: name => this.classes.has(name),
    };
  }
  append(...children) {
    for (const child of children) {
      const node = typeof child === 'string' ? { textContent: child } : child;
      if (node.parentElement) node.parentElement.children = node.parentElement.children.filter(item => item !== node);
      node.parentElement = this;
      this.children.push(node);
    }
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  get lastChild() {
    return this.children.at(-1);
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  addEventListener(name, callback) {
    if (!this.listeners.has(name)) this.listeners.set(name, []);
    this.listeners.get(name).push(callback);
  }
  emit(name) {
    for (const callback of this.listeners.get(name) ?? []) callback({ target: this });
  }
  click() {
    if (!this.disabled) this.emit('click');
  }
  focus() {}
}

async function runScenario(fromMode, repaired) {
  const elements = new Map();
  for (const tag of html.matchAll(/<[^/!][^>]*\bid="([^"]+)"[^>]*>/g)) {
    const element = new Element();
    element.hidden = /\bhidden\b/.test(tag[0]);
    element.disabled = /\bdisabled\b/.test(tag[0]);
    elements.set(tag[1], element);
  }
  const get = id => {
    assert.ok(elements.has(id), `Missing HTML control ${id}`);
    return elements.get(id);
  };
  const panel = new Element();
  panel.append(get('diagnosis-start'));
  const mode = get('mode');
  const values = new Map([
    ['taller-moto:transmision:modo:v1', fromMode],
    ['taller-moto:transmision:step:v1', fromMode === 'guided' ? '3' : '1'],
    [
      'taller-moto:transmision:reto:v1',
      JSON.stringify({ step: fromMode === 'challenge' ? 3 : 1, attempts: 4, assists: 0, hint: false }),
    ],
  ]);
  const model = new THREE.Group();
  for (const name of ['pinon', 'corona', 'cadena', 'rin_trasero', 'rueda_trasera', 'soporte']) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
    mesh.name = name;
    model.add(mesh);
  }
  const link = new THREE.Group();
  const linkMesh = new THREE.Mesh();
  linkMesh.name = 'eslabon';
  link.add(linkMesh);
  const errors = [];
  const context = createContext({
    console: { error: error => errors.push(error) },
    document: { getElementById: get, createElement: () => new Element() },
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) },
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: true }),
    ResizeObserver: class {
      observe() {}
    },
  });
  const synthetic = exports =>
    new SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
      },
      { context },
    );
  class Renderer {
    constructor() {
      this.domElement = new Element();
    }
    setPixelRatio() {}
    setSize() {}
    render() {}
  }
  class Orbit {
    constructor() {
      this.target = new THREE.Vector3();
    }
    update() {}
  }
  let driveResets = 0;
  const mocks = new Map([
    ['three', synthetic({ ...THREE, WebGLRenderer: Renderer })],
    ['three/addons/controls/OrbitControls.js', synthetic({ OrbitControls: Orbit })],
    [
      '../engine/model-loader.js',
      synthetic({
        createModelLoader: () => ({ loadAsync: async url => ({ scene: url.includes('eslabon') ? link : model }) }),
      }),
    ],
    [
      '../features/transmission/drive-bench.js',
      synthetic({
        setupDrive: () => ({
          reset: () => {
            driveResets++;
          },
          show: shown => {
            get('drive').hidden = !shown;
          },
        }),
      }),
    ],
    ['../engine/render-on-demand.js', synthetic({ renderOnDemand: () => () => {} })],
    ['../engine/camera.js', synthetic({ moveCamera: () => false })],
  ]);
  const cache = new Map();
  const load = async url => {
    if (!cache.has(url.href))
      cache.set(url.href, new SourceTextModule(await readFile(url, 'utf8'), { context, identifier: url.href }));
    return cache.get(url.href);
  };
  const entry = await load(new URL('src/pages/transmission.js', root));
  await entry.link(async (specifier, parent) => {
    if (mocks.has(specifier)) return mocks.get(specifier);
    if (specifier.endsWith('.glb?url')) return synthetic({ default: specifier });
    if (specifier === '@taller-moto/assembly-core') return load(new URL(import.meta.resolve(specifier)));
    return load(new URL(specifier, parent.identifier));
  });
  await entry.evaluate();
  assert.deepEqual(errors, [], 'Production controller initialization failed');
  assert.equal(mode.disabled, false);
  assert.equal(get('count').textContent, '3 / 3');
  get('diagnosis-start').click();
  assert.equal(get('diagnosis').hidden, false);
  assert.equal(model.getObjectByName('cadena').visible, false);
  if (repaired) {
    get('diagnosis-choices').children[2].click();
    get('diagnosis-next').click();
    get('diagnosis-inspect').click();
    assert.equal(get('drive').hidden, false);
  }
  const savesBefore = [values.get('taller-moto:transmision:step:v1'), values.get('taller-moto:transmision:reto:v1')];
  const resetsBefore = driveResets;
  mode.value = fromMode === 'guided' ? 'challenge' : 'guided';
  mode.emit('change');
  assert.equal(get('diagnosis').hidden, true, 'Changing mode must close the diagnosis panel');
  assert.equal(panel.classList.contains('diagnosis-active'), false, 'Diagnosis layout must be removed');
  for (const name of ['cadena', 'pinon', 'corona']) assert.equal(model.getObjectByName(name).visible, true, name);
  assert.equal(get('count').textContent, '1 / 3', 'Target mode progress must be restored');
  assert.equal(get('drive').hidden, true, 'Incomplete target mode must hide the test bench');
  assert.ok(driveResets > resetsBefore, 'Drive must stop on mode change');
  assert.deepEqual(
    [values.get('taller-moto:transmision:step:v1'), values.get('taller-moto:transmision:reto:v1')],
    savesBefore,
    'Changing mode must preserve both saved runs',
  );
}

for (const mode of ['guided', 'challenge']) {
  for (const repaired of [false, true]) await runScenario(mode, repaired);
}
console.log('Four controller scenarios passed: both mode directions, missing/repaired component, preserved saves.');
