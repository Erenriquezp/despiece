import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { blockParts } from '../../src/domain/final-assembly.js';
import { parseHeroCatalog } from '../../src/domain/hero-catalog.js';

// The mission act exposes a read-only debug handle (window.__mission) so tests can wait for the
// hand-over and find where to drag; the controls themselves are exercised through the real UI.
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

const ready = page => page.waitForFunction(() => window.__mission?.phase === 'playing', null, { timeout: 60_000 });
const run = page => page.evaluate(() => window.__mission.run);
const idle = page => page.waitForFunction(() => window.__mission?.busy === false);
const place = page => page.getByRole('button', { name: 'Colocar pieza' });

async function placeAllWithButton(page) {
  for (let step = 0; step < 6; step++) {
    await idle(page);
    await place(page).click();
  }
  await page.waitForFunction(() => window.__mission.run.completed);
}

test.beforeEach(async ({ page }) => {
  // Clear saves once per test, not on every navigation (the reload test needs them).
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-cleared')) return;
    localStorage.clear();
    sessionStorage.setItem('e2e-cleared', '1');
  });
});

// Software rendering in CI makes every animated frame slow: play the missions with reduced motion
// (instant moves, same rules), and keep real motion for the hand-over tests below.
test.use({ reducedMotion: 'reduce' });

test('the wheel is completed by tapping Colocar six times', { tag: '@smoke' }, async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/taller/rueda');
  await ready(page);
  await expect(page.locator('.mission-title')).toContainText('1 / 6');
  await placeAllWithButton(page);
  const finished = await run(page);
  expect(finished.done).toHaveLength(6);
  expect(finished.attempts).toBe(6);
  await expect(page.getByRole('button', { name: 'Probar giro' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Volver al banco' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Siguiente misión' })).toHaveAttribute('href', '/taller/transmision');
  expect(errors).toEqual([]);
});

test('«Siguiente misión» goes from the wheel to transmission without reloading the document', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/taller/rueda');
  await ready(page);
  await placeAllWithButton(page);
  await page.evaluate(() => (window.__sameDocument = true));
  await page.getByRole('link', { name: 'Siguiente misión' }).click();
  await expect(page).toHaveURL(/\/taller\/transmision$/);
  await page.waitForFunction(
    () => window.__mission?.run.mission === 'transmision' && window.__mission.phase === 'playing',
    null,
    {
      timeout: 60_000,
    },
  );
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
  await expect(page.locator('.mission-title')).toContainText('Transmisión · 1 / 3');
  expect(errors).toEqual([]);
});

test('the wheel is completed by dragging each part along its path', async ({ page }) => {
  // Every pointer move waits for a frame, about 2 s each at 1280 × 800 with software rendering.
  test.slow();
  const errors = collectErrors(page);
  await page.goto('/taller/rueda');
  await ready(page);
  for (let step = 0; step < 6; step++) {
    await idle(page);
    const { start, end } = await page.evaluate(() => window.__mission.pathOnScreen());
    await page.mouse.move(start[0], start[1]);
    await page.mouse.down();
    for (let i = 1; i <= 3; i++)
      await page.mouse.move(start[0] + ((end[0] - start[0]) * i) / 3, start[1] + ((end[1] - start[1]) * i) / 3);
    await page.mouse.up();
  }
  await page.waitForFunction(() => window.__mission.run.completed);
  expect((await run(page)).attempts).toBe(6);
  expect(errors).toEqual([]);
});

test('an early release returns the part and costs nothing', async ({ page }) => {
  await page.goto('/taller/rueda');
  await ready(page);
  const { start, end } = await page.evaluate(() => window.__mission.pathOnScreen());
  await page.mouse.move(start[0], start[1]);
  await page.mouse.down();
  await page.mouse.move(start[0] + (end[0] - start[0]) * 0.4, start[1] + (end[1] - start[1]) * 0.4);
  await page.mouse.up();
  await idle(page);
  const state = await run(page);
  expect(state.done).toEqual([]);
  expect(state.attempts).toBe(0);
});

test('the wheel is completed by keyboard only', async ({ page }) => {
  await page.goto('/taller/rueda');
  await ready(page);
  await page.keyboard.press('Tab');
  for (let step = 0; step < 6; step++) {
    await idle(page);
    await place(page).focus();
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(() => window.__mission.run.completed);
  expect((await run(page)).attempts).toBe(6);
});

test('a double click on Colocar places one move and counts one attempt', async ({ page }) => {
  await page.goto('/taller/rueda');
  await ready(page);
  await place(page).dblclick();
  await idle(page);
  const state = await run(page);
  expect(state.done).toHaveLength(1);
  expect(state.attempts).toBe(1);
});

test('a reload mid-mission resumes at the last move with the same mode and counters', async ({ page }) => {
  await page.goto('/taller/rueda');
  await ready(page);
  await page.getByRole('button', { name: 'Reto' }).click();
  await idle(page);
  await page.getByRole('button', { name: 'Pista' }).click();
  await place(page).click();
  await idle(page);
  await page.locator('.mission-chip', { hasText: 'Eje' }).click();
  await place(page).click();
  await idle(page);
  const before = await run(page);
  expect(before.done).toEqual(['rin', 'eje']);
  await page.reload();
  await ready(page);
  const after = await run(page);
  expect(after.mode).toBe('reto');
  expect(after.done).toEqual(before.done);
  expect(after.attempts).toBe(before.attempts);
  expect(after.hints).toBe(1);
  await expect(page.getByRole('button', { name: 'Reto' })).toHaveAttribute('aria-pressed', 'true');
});

test('Reto: a wrong part costs an attempt and switching mode resumes the other run', async ({ page }) => {
  await page.goto('/taller/rueda');
  await ready(page);
  await page.getByRole('button', { name: 'Reto' }).click();
  await idle(page);
  await page.locator('.mission-chip', { hasText: 'Seguro' }).click();
  await place(page).click();
  await idle(page);
  let state = await run(page);
  expect(state.done).toEqual([]);
  expect(state.attempts).toBe(1);
  await expect(page.locator('.mission-message')).not.toBeEmpty();
  await page.getByRole('button', { name: 'Guiado' }).click();
  await idle(page);
  state = await run(page);
  expect(state.mode).toBe('guiado');
  expect(state.attempts).toBe(0);
});

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('Explore → Ir al banco runs the hand-over without reloading the document', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/explorar/rueda-delantera');
    await page.waitForFunction(() => document.getElementById('stage')?.classList.contains('ready'), null, {
      timeout: 60_000,
    });
    await page.evaluate(() => (window.__sameDocument = true));
    await page.getByRole('link', { name: 'Ir al banco' }).click();
    await expect(page).toHaveURL(/\/taller\/rueda$/);
    await ready(page);
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Back during the hand-over returns to Explore with no bench left', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/explorar/rueda-delantera');
    await page.waitForFunction(() => document.getElementById('stage')?.classList.contains('ready'), null, {
      timeout: 60_000,
    });
    await page.getByRole('link', { name: 'Ir al banco' }).click();
    await page.waitForFunction(() => window.__mission?.phase === 'entering' || window.__mission?.phase === 'playing');
    await page.goBack();
    await expect(page).toHaveURL(/\/explorar\/rueda-delantera$/);
    await expect(page.locator('.system-card')).toContainText('Rueda delantera');
    await expect(page.locator('.mission-bar')).toHaveCount(0);
    expect(await page.evaluate(() => window.__mission?.phase ?? 'gone')).toBe('gone');
    expect(errors).toEqual([]);
  });
});

test('resizing mid-mission keeps the drag working', async ({ page }) => {
  await page.goto('/taller/rueda');
  await ready(page);
  const size = page.viewportSize();
  await page.setViewportSize({ width: Math.round(size.width * 0.8), height: size.height });
  await page.waitForTimeout(500);
  await idle(page);
  const { start, end } = await page.evaluate(() => window.__mission.pathOnScreen());
  expect(start[0]).toBeGreaterThan(0);
  expect(end[0]).toBeLessThan(Math.round(size.width * 0.8));
  await page.mouse.move(start[0], start[1]);
  await page.mouse.down();
  for (let i = 1; i <= 3; i++)
    await page.mouse.move(start[0] + ((end[0] - start[0]) * i) / 3, start[1] + ((end[1] - start[1]) * i) / 3);
  await page.mouse.up();
  await idle(page);
  expect((await run(page)).done).toHaveLength(1);
});

test('reduced motion: the hand-over is a cut', async ({ page }) => {
  await page.goto('/taller/rueda');
  await ready(page);
  expect(await page.evaluate(() => window.__mission.handOverMs)).toBe(0);
});

test('an unknown mission shows a card with a way back', async ({ page }) => {
  await page.goto('/taller/no-existe');
  await expect(page.locator('.mission-missing')).toContainText('No encontramos esa misión');
  await expect(page.getByRole('link', { name: 'Volver al banco' })).toBeVisible();
});

test('without 3D the mission shows its static card', async ({ page }) => {
  await page.goto('/taller/rueda?nogl');
  await expect(page.locator('.mission-static')).toBeVisible();
  await expect(page.locator('.mission-static img')).toHaveAttribute('src', /rueda_delantera/);
});

test(
  'the hub lists the missions with their state and opens the wheel without a reload',
  { tag: '@smoke' },
  async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/taller');
    await expect(page.locator('.workshop h1')).toHaveText('Banco');
    await expect(page.locator('.workshop-card')).toHaveCount(5);
    await expect(page.locator('.workshop-card').first()).toContainText('8 piezas · 6 pasos');
    await expect(page.locator('.workshop-card.soon')).toHaveCount(1);
    await expect(page.locator('.workshop-card.soon')).toContainText('Vitrina');
    await expect(page.locator('.workshop-card', { hasText: 'Cierre' })).toContainText('353 piezas · 7 bloques');
    await expect(page.getByRole('link', { name: 'Empezar: Cierre' })).toHaveAttribute('href', '/taller/ensamblaje');
    await expect(page.getByRole('link', { name: 'Empezar: Transmisión' })).toHaveAttribute(
      'href',
      '/taller/transmision',
    );
    await page.evaluate(() => (window.__sameDocument = true));
    await page.getByRole('link', { name: 'Empezar: Rueda delantera' }).click();
    await expect(page).toHaveURL(/\/taller\/rueda$/);
    await ready(page);
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    await placeAllWithButton(page);
    await page.getByRole('link', { name: 'Volver al banco' }).click();
    await expect(page).toHaveURL(/\/taller$/);
    await expect(page.locator('.workshop-card').first()).toContainText('Hecha ✓');
    await expect(page.getByRole('link', { name: 'Repetir: Rueda delantera' })).toBeVisible();
    expect(errors).toEqual([]);
  },
);

test('Back and Forward move between Explore, the hub and the wheel', async ({ page }) => {
  await page.goto('/explorar');
  await page.getByRole('link', { name: 'Banco', exact: true }).click();
  await expect(page).toHaveURL(/\/taller$/);
  await page.getByRole('link', { name: 'Empezar: Rueda delantera' }).click();
  await ready(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/taller$/);
  await expect(page.locator('.workshop-card')).toHaveCount(5);
  await page.goBack();
  await expect(page).toHaveURL(/\/explorar$/);
  await expect(page.locator('.dock')).toHaveCount(1);
  await page.goForward();
  await expect(page).toHaveURL(/\/taller$/);
});

test('a backup exported from the hub restores runs of all three missions after clearing', async ({ page }) => {
  // Three benches load in a row, each ~15 s with software rendering.
  test.slow();
  await page.goto('/taller/rueda');
  await ready(page);
  await place(page).click();
  await idle(page);
  await page.goto('/taller/transmision');
  await ready(page);
  await place(page).click();
  await idle(page);
  await page.goto('/taller/suspension');
  await ready(page);
  await page.getByRole('button', { name: 'Colocar en pata izquierda' }).click();
  await idle(page);
  await page.goto('/taller');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar progreso' }).click();
  const file = await (await download).path();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator('.workshop input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await expect(page.locator('.workshop-status')).toHaveText('Respaldo aplicado.');
  const saved = await page.evaluate(() =>
    ['rueda', 'transmision', 'suspension'].map(
      id => JSON.parse(localStorage.getItem(`taller-moto:mision:${id}:run:guiado:v2`))?.done,
    ),
  );
  expect(saved).toEqual([['rin'], ['pinon'], ['resorte_izquierdo']]);
});

test('the retired pages land in the shell', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/rueda.html');
  await expect(page).toHaveURL(/\/taller\/rueda$/);
  await page.goto('/taller.html');
  await expect(page).toHaveURL(/\/taller$/);
  await expect(page.locator('.workshop h1')).toHaveText('Banco');
});

test('the retired transmission, suspension and evaluation pages land in the shell', async ({ page }) => {
  for (const [from, to] of [
    ['/transmision.html', /\/taller\/transmision$/],
    ['/suspension.html?x=1', /\/taller\/suspension$/],
    ['/evaluacion.html', /\/taller$/],
  ]) {
    const response = await page.goto(from);
    expect(response?.request().redirectedFrom()?.url(), from).toContain(from.split('?')[0]);
    await expect(page).toHaveURL(to);
  }
});

test('a transmission Reto run saved on the old page resumes at /taller/transmision', async ({ page }) => {
  await page.goto('/taller');
  await page.evaluate(() => {
    localStorage.setItem('taller-moto:transmision:modo:v1', 'challenge');
    localStorage.setItem('taller-moto:transmision:reto:v1', '{"step":1,"attempts":3,"assists":1,"hint":false}');
  });
  await page.goto('/taller/transmision');
  await ready(page);
  expect(await run(page)).toMatchObject({ mode: 'reto', done: ['pinon'], attempts: 3, hints: 1 });
  await expect(page.getByRole('button', { name: 'Reto' })).toHaveAttribute('aria-pressed', 'true');
});

test('a suspension bitmask saved on the old page shows the right spring mounted', async ({ page }) => {
  await page.goto('/taller');
  await page.evaluate(() => localStorage.setItem('taller-moto:suspension:montaje:v1', '2'));
  await page.goto('/taller/suspension');
  await ready(page);
  expect((await run(page)).done).toEqual(['resorte_derecho']);
  await expect(page.locator('.mission-chip', { hasText: 'Resorte der.' })).toHaveAttribute('data-state', 'done');
});

test('the hub opens transmission and suspension without a reload, and Back returns to the hub', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/taller');
  await page.evaluate(() => (window.__sameDocument = true));
  for (const [name, path] of [
    ['Transmisión', 'transmision'],
    ['Suspensión', 'suspension'],
  ]) {
    await page.getByRole('link', { name: `Empezar: ${name}` }).click();
    await expect(page).toHaveURL(new RegExp(`/taller/${path}$`));
    await page.waitForFunction(
      id => window.__mission?.run.mission === id && window.__mission.phase === 'playing',
      path,
      {
        timeout: 60_000,
      },
    );
    await page.goBack();
    await expect(page).toHaveURL(/\/taller$/);
    await expect(page.locator('.workshop h1')).toHaveText('Banco');
  }
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
  expect(errors).toEqual([]);
});

test('«Siguiente misión» chains wheel → transmission → suspension → final assembly without a reload', async ({
  page,
}) => {
  test.slow();
  const playing = id =>
    page.waitForFunction(id => window.__mission?.run.mission === id && window.__mission.phase === 'playing', id, {
      timeout: 60_000,
    });
  await page.goto('/taller/rueda');
  await ready(page);
  await page.evaluate(() => (window.__sameDocument = true));
  await placeAllWithButton(page);
  await page.getByRole('link', { name: 'Siguiente misión' }).click();
  await playing('transmision');
  for (let step = 0; step < 3; step++) {
    await idle(page);
    await place(page).click();
  }
  await page.waitForFunction(() => window.__mission.run.completed);
  await page.getByRole('link', { name: 'Siguiente misión' }).click();
  await playing('suspension');
  await page.getByRole('button', { name: 'Colocar en pata izquierda' }).click();
  await idle(page);
  await page.getByRole('button', { name: 'Colocar en pata derecha' }).click();
  await page.waitForFunction(() => window.__mission.run.completed);
  await page.getByRole('link', { name: 'Siguiente misión' }).click();
  await playing('ensamblaje');
  await page.locator('.navbar').getByRole('link', { name: 'Banco', exact: true }).click();
  await expect(page).toHaveURL(/\/taller$/);
  await expect(page.locator('.workshop-badge.done')).toHaveCount(3);
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
});

test('the hub works without 3D', async ({ page }) => {
  await page.goto('/taller?nogl');
  await expect(page.locator('.workshop-card')).toHaveCount(5);
});

test('the story ends with a link to the hub that does not reload', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => (window.__sameDocument = true));
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.getByRole('link', { name: 'Ir al banco' }).click();
  await expect(page).toHaveURL(/\/taller$/);
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
});

// Whole-branch review: input, camera, storage and loading cases.
test.describe('review fixes', () => {
  const drag = async (page, from, to, steps = 3) => {
    await page.mouse.move(from[0], from[1]);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++)
      await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
  };

  test('in Guiado the silhouette marks where the next part lands on this step', async ({ page }) => {
    await page.goto('/taller/rueda');
    await ready(page);
    for (let step = 0; step < 5; step++) {
      await idle(page);
      const { ghost, path } = await page.evaluate(() => ({
        ghost: window.__mission.ghostOnScreen(),
        path: window.__mission.pathOnScreen(),
      }));
      expect(Math.hypot(ghost[0] - path.end[0], ghost[1] - path.end[1]), `step ${step + 1}`).toBeLessThan(4);
      await place(page).click();
    }
  });

  test('Reto: two quick grabs of a part that is not next cost one attempt', async ({ page }) => {
    await page.goto('/taller/rueda');
    await ready(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    const { start } = await page.evaluate(() => window.__mission.partOnScreen('seguro'));
    await page.mouse.click(start[0], start[1]);
    await page.mouse.click(start[0], start[1]);
    await idle(page);
    const state = await run(page);
    expect(state.done).toEqual([]);
    expect(state.attempts).toBe(1);
  });

  test('a mode switch is ignored while a part is being dragged', async ({ page }) => {
    await page.goto('/taller/rueda');
    await ready(page);
    await idle(page);
    const { start, end } = await page.evaluate(() => window.__mission.pathOnScreen());
    await drag(page, start, [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]);
    await page.getByRole('button', { name: 'Reto' }).dispatchEvent('click');
    await page.mouse.move(end[0], end[1]);
    await page.mouse.up();
    await idle(page);
    const state = await run(page);
    expect(state.mode).toBe('guiado');
    expect(state.done).toEqual(['rin']);
  });

  test('a cancelled pointer returns the part even past the snap point', async ({ page }) => {
    await page.goto('/taller/rueda');
    await ready(page);
    await idle(page);
    const { start, end } = await page.evaluate(() => window.__mission.pathOnScreen());
    await drag(page, start, end);
    await page.locator('#stage canvas').dispatchEvent('pointercancel', { pointerId: 1, isPrimary: true });
    await page.mouse.up();
    await idle(page);
    const state = await run(page);
    expect(state.done).toEqual([]);
    expect(state.attempts).toBe(0);
  });

  test('orbiting the camera once the bench has settled redraws the stage', async ({ page }) => {
    await page.goto('/taller/rueda');
    await ready(page);
    await idle(page);
    // Wait until the stage is idle (no frames for half a second).
    await page.waitForFunction(
      () =>
        new Promise(resolve => {
          const before = window.__mission.frames;
          setTimeout(() => resolve(window.__mission.frames === before), 500);
        }),
      null,
      { polling: 600, timeout: 30_000 },
    );
    const before = await page.evaluate(() => window.__mission.frames);
    const { height } = page.viewportSize();
    await drag(page, [12, height / 2], [112, height / 2 - 20], 5);
    await page.mouse.up();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__mission.frames)).toBeGreaterThan(before);
    expect((await run(page)).attempts).toBe(0);
  });

  test('with storage writes blocked, switching modes keeps each run for the session', async ({ page }) => {
    const errors = collectErrors(page);
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('Storage is full', 'QuotaExceededError');
      };
    });
    await page.goto('/taller/rueda');
    await ready(page);
    for (let step = 0; step < 2; step++) {
      await idle(page);
      await place(page).click();
    }
    await idle(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    expect((await run(page)).done).toEqual([]);
    await page.getByRole('button', { name: 'Guiado' }).click();
    await idle(page);
    expect((await run(page)).done).toHaveLength(2);
    expect(errors).toEqual([]);
  });

  test('a bench that fails to download shows the static card with a way back', async ({ page }) => {
    await page.route(/bench-rueda[^/]*\.glb/, route => route.abort());
    await page.goto('/taller/rueda');
    await expect(page.locator('.mission-static')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.mission-failed')).toBeVisible();
    await page.getByRole('link', { name: 'Volver al banco' }).click();
    await expect(page.locator('.workshop h1')).toHaveText('Banco');
    await expect(page.locator('.mission-static')).toHaveCount(0);
  });

  test('a stalled bench download does not hold up leaving the mission', async ({ page }) => {
    await page.route(/bench-rueda[^/]*\.glb/, () => {});
    const requested = page.waitForRequest(/bench-rueda[^/]*\.glb/, { timeout: 60_000 });
    await page.goto('/taller/rueda');
    await requested;
    await page.getByRole('navigation').getByRole('link', { name: 'Banco', exact: true }).click();
    await expect(page).toHaveURL(/\/taller$/);
    await expect(page.locator('.workshop h1')).toHaveText('Banco', { timeout: 10_000 });
    await expect(page.locator('.mission')).toBeHidden();
  });
});

test.describe('Suspensión: the target is an explicit choice', () => {
  const leg = (page, side) => page.getByRole('button', { name: `Colocar en pata ${side}` });
  const dragAlong = async (page, { start, end }) => {
    await page.mouse.move(start[0], start[1]);
    await page.mouse.down();
    for (let i = 1; i <= 3; i++)
      await page.mouse.move(start[0] + ((end[0] - start[0]) * i) / 3, start[1] + ((end[1] - start[1]) * i) / 3);
    await page.mouse.up();
  };

  test('by keyboard: each spring placed with its own leg’s button', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/taller/suspension');
    await ready(page);
    await expect(page.locator('.mission-title')).toContainText('Suspensión · 1 / 2');
    await expect(place(page)).toBeHidden();
    await expect(leg(page, 'derecha')).toBeVisible(); // each spring offers both legs
    await leg(page, 'izquierda').focus();
    await page.keyboard.press('Enter');
    await idle(page);
    await leg(page, 'derecha').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__mission.run.completed);
    const state = await run(page);
    expect(state.done).toEqual(['resorte_izquierdo', 'resorte_derecho']);
    expect(state.attempts).toBe(2);
    await expect(page.getByRole('heading', { name: '¡Suspensión montada!' })).toBeVisible();
    await expect(page.locator('.mission-done').getByRole('link', { name: 'Volver al banco' })).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('the wrong leg’s button is rejected with a message and costs one attempt in Reto', async ({ page }) => {
    await page.goto('/taller/suspension');
    await ready(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    await page.locator('.mission-chip', { hasText: 'Resorte izq.' }).click();
    await expect(leg(page, 'izquierda')).toBeVisible();
    await leg(page, 'derecha').click();
    await idle(page);
    const state = await run(page);
    expect(state.done).toEqual([]);
    expect(state.attempts).toBe(1);
    await expect(page.locator('.mission-message')).toHaveText('Ese no es su sitio.');
  });

  test('a drag released over the wrong leg returns the spring and costs one attempt in Reto', async ({ page }) => {
    test.slow();
    await page.goto('/taller/suspension');
    await ready(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    await page.locator('.mission-chip', { hasText: 'Resorte izq.' }).click();
    await idle(page);
    const paths = await page.evaluate(() => window.__mission.pathsOnScreen());
    const before = await page.evaluate(() => window.__mission.partOnScreen('resorte_izquierdo').start);
    await dragAlong(
      page,
      paths.find(path => path.offer === 'pata_derecha'),
    );
    await idle(page);
    const state = await run(page);
    expect(state.done).toEqual([]);
    expect(state.attempts).toBe(1);
    const after = await page.evaluate(() => window.__mission.partOnScreen('resorte_izquierdo').start);
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(4);
    await expect(page.locator('.mission-message')).toHaveText('Ese no es su sitio.');
  });

  test('a release is scored over the leg it is let go on, not the last move', async ({ page }) => {
    await page.goto('/taller/suspension');
    await ready(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    await page.locator('.mission-chip', { hasText: 'Resorte izq.' }).click();
    await idle(page);
    const paths = await page.evaluate(() => window.__mission.pathsOnScreen());
    const own = paths.find(path => path.offer === 'pata_izquierda');
    const other = paths.find(path => path.offer === 'pata_derecha');
    // The last move ends over its own leg; the release happens over the other one.
    await page.evaluate(
      ([down, moved, up]) => {
        const canvas = document.querySelector('#scene canvas');
        const fire = (type, [clientX, clientY]) =>
          canvas.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              pointerType: 'mouse',
              isPrimary: true,
              button: 0,
              buttons: type === 'pointerup' ? 0 : 1,
              clientX,
              clientY,
            }),
          );
        fire('pointerdown', down);
        fire('pointermove', moved);
        fire('pointerup', up);
      },
      [own.start, own.end, other.end],
    );
    await idle(page);
    const state = await run(page);
    expect(state.done).toEqual([]);
    expect(state.attempts).toBe(1);
    await expect(page.locator('.mission-message')).toHaveText('Ese no es su sitio.');
  });

  test('an orbit that starts on the other leg costs nothing in Reto', async ({ page }) => {
    await page.goto('/taller/suspension');
    await ready(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    await page.locator('.mission-chip', { hasText: 'Resorte izq.' }).click();
    await idle(page);
    const [x, y] = await page.evaluate(() => window.__mission.nodeOnScreen('pata_derecha'));
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 4; i++) await page.mouse.move(x + i * 15, y);
    await page.mouse.up();
    await idle(page);
    expect(await run(page)).toMatchObject({ done: [], attempts: 0 });
  });

  test('a pinch that starts on the other leg costs nothing in Reto', async ({ page }) => {
    await page.goto('/taller/suspension');
    await ready(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    await page.locator('.mission-chip', { hasText: 'Resorte izq.' }).click();
    await idle(page);
    const leg = await page.evaluate(() => window.__mission.nodeOnScreen('pata_derecha'));
    // One finger rests on the wrong leg, a second joins to zoom, the first lifts without moving.
    await page.evaluate(([x, y]) => {
      const canvas = document.querySelector('#scene canvas');
      const touch = (type, pointerId, clientX, clientY) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId,
            pointerType: 'touch',
            isPrimary: pointerId === 2,
            clientX,
            clientY,
          }),
        );
      touch('pointerdown', 2, x, y);
      touch('pointerdown', 3, x + 120, y + 120);
      touch('pointerup', 2, x, y);
      touch('pointerup', 3, x + 120, y + 120);
    }, leg);
    await idle(page);
    expect(await run(page)).toMatchObject({ done: [], attempts: 0 });
  });

  test('each spring is completed by dragging it onto its leg', async ({ page }) => {
    test.slow();
    const errors = collectErrors(page);
    await page.goto('/taller/suspension');
    await ready(page);
    for (let step = 0; step < 2; step++) {
      await idle(page);
      await dragAlong(page, await page.evaluate(() => window.__mission.pathOnScreen()));
    }
    await page.waitForFunction(() => window.__mission.run.completed);
    expect((await run(page)).attempts).toBe(2);
    expect(errors).toEqual([]);
  });

  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('a drag released while the mission leaves places and saves nothing', async ({ page }) => {
      test.slow();
      const errors = collectErrors(page);
      await page.goto('/taller/suspension');
      await ready(page);
      await idle(page);
      const { start, end } = await page.evaluate(() => window.__mission.pathOnScreen());
      // Synthetic pointer events; each reports the act's phase in the same task as its dispatch, so
      // the release provably lands while the act is leaving.
      const fire = (type, point) =>
        page.evaluate(
          ([type, [clientX, clientY]]) => {
            const phase = window.__mission?.phase;
            document.querySelector('#scene canvas').dispatchEvent(
              new PointerEvent(type, {
                bubbles: true,
                cancelable: true,
                pointerId: 1,
                pointerType: 'mouse',
                isPrimary: true,
                button: 0,
                buttons: type === 'pointerup' ? 0 : 1,
                clientX,
                clientY,
              }),
            );
            return phase;
          },
          [type, point],
        );
      await fire('pointerdown', start);
      await fire('pointermove', end); // past the snap point
      // Leave with the spring still held (as a Back gesture would), then let go during the exit.
      await page.evaluate(() => document.querySelector('nav a[href="/taller"]').click());
      await page.waitForFunction(() => window.__mission?.phase === 'leaving');
      expect(await fire('pointerup', end)).toBe('leaving');
      // Released at the end of its path, the spring would be placed and saved at once (no animation
      // left to play), so a short wait is enough to see that nothing was. The test does not wait for
      // the exit to finish: headless Chromium with software GL can stop servicing animation frames
      // during it, which says nothing about the game.
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => window.__mission?.run.done ?? [])).toEqual([]);
      const saved = await page.evaluate(() => localStorage.getItem('taller-moto:mision:suspension:run:guiado:v2'));
      expect(saved === null ? [] : JSON.parse(saved).done).toEqual([]);
      expect(errors).toEqual([]);
    });

    // The exit above is left stalled with its WebGPU canvas; unload it so its software renderer
    // does not hold up the next test's browser context. Unloading it can be slow; it never fails the test.
    test.afterEach(async ({ page }) => {
      await page.goto('about:blank', { timeout: 60_000 }).catch(() => {});
    });
  });

  test('tapping a leg with a spring selected places it there', async ({ page }) => {
    await page.goto('/taller/suspension');
    await ready(page);
    await page.locator('.mission-chip', { hasText: 'Resorte der.' }).click();
    await idle(page);
    const [x, y] = await page.evaluate(() => window.__mission.nodeOnScreen('pata_derecha'));
    await page.mouse.click(x, y);
    await page.waitForFunction(() => window.__mission.run.done.length === 1);
    expect((await run(page)).done).toEqual(['resorte_derecho']);
  });

  test('the springs can go in either order', async ({ page }) => {
    await page.goto('/taller/suspension');
    await ready(page);
    await page.locator('.mission-chip', { hasText: 'Resorte der.' }).click();
    await leg(page, 'derecha').click();
    await idle(page);
    await leg(page, 'izquierda').click();
    await page.waitForFunction(() => window.__mission.run.completed);
    expect((await run(page)).done).toEqual(['resorte_derecho', 'resorte_izquierdo']);
  });
});

test.describe('Transmisión: the drive bench', () => {
  const reward = page => page.evaluate(() => window.__mission.reward);
  const finish = async page => {
    await page.goto('/taller/transmision');
    await ready(page);
    for (let step = 0; step < 3; step++) {
      await idle(page);
      await place(page).click();
    }
    await page.waitForFunction(() => window.__mission.run.completed);
  };

  test('completed by drag, then the bench runs, pauses, reverses and stops on undo', async ({ page }) => {
    test.slow();
    const errors = collectErrors(page);
    await page.goto('/taller/transmision');
    await ready(page);
    for (let step = 0; step < 3; step++) {
      await idle(page);
      const { start, end } = await page.evaluate(() => window.__mission.pathOnScreen());
      await page.mouse.move(start[0], start[1]);
      await page.mouse.down();
      for (let i = 1; i <= 3; i++)
        await page.mouse.move(start[0] + ((end[0] - start[0]) * i) / 3, start[1] + ((end[1] - start[1]) * i) / 3);
      await page.mouse.up();
    }
    await page.waitForFunction(() => window.__mission.run.completed);
    await expect(page.getByRole('heading', { name: '¡Transmisión montada!' })).toBeVisible();
    expect((await reward(page)).running).toBe(false);
    await page.getByRole('button', { name: 'Iniciar prueba' }).click();
    await page.waitForFunction(() => window.__mission.reward.running && window.__mission.reward.links);
    expect((await reward(page)).chainVisible).toBe(false);
    await page.waitForFunction(() => window.__mission.reward.turn > 0);
    await page.getByRole('button', { name: 'Pausar prueba' }).click();
    expect((await reward(page)).running).toBe(false);
    await page.getByRole('button', { name: 'Invertir sentido' }).click();
    await expect(page.getByRole('button', { name: 'Invertir sentido' })).toHaveAttribute('aria-pressed', 'true');
    const paused = (await reward(page)).turn;
    await page.getByRole('button', { name: 'Reanudar prueba' }).click();
    await page.waitForFunction(turn => window.__mission.reward.turn < turn, paused);
    await page.getByRole('button', { name: 'Deshacer' }).click();
    const after = await reward(page);
    expect(after).toMatchObject({ running: false, links: false, chainVisible: true });
    expect(errors).toEqual([]);
  });

  test('by keyboard only, including starting the drive bench', async ({ page }) => {
    await page.goto('/taller/transmision');
    await ready(page);
    for (let step = 0; step < 3; step++) {
      await idle(page);
      await place(page).focus();
      await page.keyboard.press('Enter');
    }
    await page.waitForFunction(() => window.__mission.run.completed);
    await page.getByRole('button', { name: 'Iniciar prueba' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__mission.reward.running);
  });

  test('the readouts follow the speed slider', async ({ page }) => {
    await finish(page);
    await expect(page.locator('.mission-readout')).toHaveText('Piñón 45 rpm · Rueda 31 rpm');
    await page.getByLabel('Velocidad del piñón').fill('90');
    await expect(page.locator('.mission-readout')).toHaveText('Piñón 90 rpm · Rueda 63 rpm');
  });

  test('a stalled link download does not start the bench after undo', async ({ page }) => {
    let held = null;
    await page.route(/eslabon[^/]*\.glb/, route => (held = route));
    await finish(page);
    await page.getByRole('button', { name: 'Iniciar prueba' }).click();
    await expect.poll(() => held !== null).toBe(true);
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await held.continue();
    await page.waitForFunction(() => window.__mission.reward.loaded);
    expect(await reward(page)).toMatchObject({ running: false, links: false, chainVisible: true });
  });
});

test.describe('Suspensión: the compression bench', () => {
  const reward = page => page.evaluate(() => window.__mission.reward);
  const finish = async page => {
    await page.goto('/taller/suspension');
    await ready(page);
    await page.getByRole('button', { name: 'Colocar en pata izquierda' }).click();
    await idle(page);
    await page.getByRole('button', { name: 'Colocar en pata derecha' }).click();
    await page.waitForFunction(() => window.__mission.run.completed);
  };

  test('the bench cycles and Liberar returns both springs to rest', async ({ page }) => {
    const errors = collectErrors(page);
    await finish(page);
    expect((await reward(page)).running).toBe(false);
    await page.getByRole('button', { name: 'Reproducir ciclo' }).click();
    await page.waitForFunction(() => window.__mission.reward.running && window.__mission.reward.amount > 0);
    expect((await reward(page)).held).toEqual(['resorte_izquierdo', 'resorte_derecho']);
    await page.getByRole('button', { name: 'Liberar resortes' }).click();
    expect(await reward(page)).toMatchObject({ running: false, amount: 0 });
    await expect(page.getByLabel(/Acortamiento/)).toHaveValue('0');
    expect(errors).toEqual([]);
  });

  test('one spring can be compressed alone', async ({ page }) => {
    await finish(page);
    await page.getByRole('button', { name: 'Izquierdo', exact: true }).click();
    await page.getByLabel(/Acortamiento/).fill('20');
    expect(await reward(page)).toMatchObject({ amount: 20, side: 'izquierdo', held: ['resorte_izquierdo'] });
  });

  test('Reiniciar while cycling stops the bench and returns the springs', async ({ page }) => {
    await finish(page);
    await page.getByRole('button', { name: 'Reproducir ciclo' }).click();
    await page.waitForFunction(() => window.__mission.reward.running);
    await idle(page); // past the placement lock, so Reiniciar is not silently ignored
    await page.getByRole('button', { name: 'Reiniciar' }).click();
    expect(await reward(page)).toMatchObject({ running: false, amount: 0, held: [] });
    expect((await run(page)).done).toEqual([]);
  });
});

test.describe('Cierre: blocks of the hero', () => {
  const ORDER = ['direccion', 'rueda', 'motor', 'trasera', 'transmision', 'escape', 'carroceria'];
  const chip = (page, text) => page.locator('.mission-chip', { hasText: text });
  const open = async page => {
    await page.goto('/taller/ensamblaje');
    await ready(page);
    await idle(page);
  };

  test('the final assembly is completed with the button', { tag: '@smoke' }, async ({ page }) => {
    const errors = collectErrors(page);
    await open(page);
    await expect(page.locator('.mission-title')).toContainText('Cierre · 1 / 7');
    for (let step = 0; step < 7; step++) {
      await idle(page);
      await place(page).click();
    }
    await page.waitForFunction(() => window.__mission.run.completed);
    const finished = await run(page);
    expect(finished.done).toEqual(ORDER);
    expect(finished.attempts).toBe(7);
    await expect(page.locator('.mission-done')).toContainText('¡Moto terminada!');
    expect(errors).toEqual([]);
  });

  test('the final assembly is completed by dragging each block', async ({ page }) => {
    test.slow();
    const errors = collectErrors(page);
    await open(page);
    for (let step = 0; step < 7; step++) {
      await idle(page);
      const { points } = await page.evaluate(() => window.__mission.pathOnScreen());
      await page.mouse.move(points[0].point[0], points[0].point[1]);
      await page.mouse.down();
      for (const { point } of points.slice(1)) await page.mouse.move(point[0], point[1]);
      await page.mouse.up();
      await page.waitForFunction(count => window.__mission.run.done.length === count, step + 1);
    }
    expect((await run(page)).done).toEqual(ORDER);
    expect((await run(page)).attempts).toBe(7);
    expect(errors).toEqual([]);
  });

  test('the final assembly is completed by keyboard only', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Tab');
    for (let step = 0; step < 7; step++) {
      await idle(page);
      await place(page).focus();
      await page.keyboard.press('Enter');
    }
    await page.waitForFunction(() => window.__mission.run.completed);
  });

  test('a block tried too early names what that block is missing; Reto charges it and reveals nothing', async ({
    page,
  }) => {
    await open(page);
    await chip(page, 'Escape').click();
    await place(page).click();
    await expect(page.locator('.mission-message')).toHaveText('Todavía no: primero «Motor».');
    expect((await run(page)).attempts).toBe(0);
    await idle(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    await chip(page, 'Escape').click();
    await place(page).click();
    await expect(page.locator('.mission-message')).toHaveText('Esa pieza aún no va.');
    expect(await run(page)).toMatchObject({ mode: 'reto', attempts: 1, done: [] });
    expect(await page.evaluate(() => window.__mission.ghostOnScreen())).toBeNull();
  });

  test('a tap on the frame costs nothing and says nothing', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Reto' }).click();
    await idle(page);
    const spot = await page.evaluate(() => window.__mission.nodeOnScreen('chasis'));
    // The frame is open in the middle: probe around it until the pick says «chasis».
    const hit = await page.evaluate(([x, y]) => {
      for (let r = 0; r < 70; r += 5)
        for (let a = 0; a < 12; a++) {
          const point = [x + r * Math.cos((a * Math.PI) / 6), y + r * Math.sin((a * Math.PI) / 6)];
          if (window.__mission.nodeUnder(point) === 'chasis') return point;
        }
      return null;
    }, spot);
    expect(hit).not.toBeNull();
    await page.mouse.click(hit[0], hit[1]);
    expect(await run(page)).toMatchObject({ attempts: 0, done: [] });
    await expect(page.locator('.mission-message')).toBeEmpty();
  });

  test('rotating the screen mid-drag drops the drag and keeps placed blocks', async ({ page }) => {
    test.slow();
    await open(page);
    await place(page).click();
    await idle(page);
    const { width, height } = page.viewportSize();
    const { points } = await page.evaluate(() => window.__mission.pathOnScreen());
    await page.mouse.move(points[0].point[0], points[0].point[1]);
    await page.mouse.down();
    await page.mouse.move(points[1].point[0], points[1].point[1]);
    expect(await page.evaluate(() => window.__mission.busy || window.__mission.dragging)).toBe(true);
    await page.setViewportSize({ width: height, height: width });
    await page.waitForFunction(() => window.__mission.dragging === false);
    await page.mouse.up();
    await idle(page);
    expect(await run(page)).toMatchObject({ attempts: 1, done: ['direccion'] });
    await place(page).click();
    await page.waitForFunction(() => window.__mission.run.done.length === 2);
  });

  test('a reload mid-mission restores the placed blocks', async ({ page }) => {
    await open(page);
    for (const name of ['Motor', 'Escape']) {
      await idle(page);
      await chip(page, name).click();
      await place(page).click();
    }
    await page.waitForFunction(() => window.__mission.run.done.length === 2);
    await page.reload();
    await ready(page);
    expect((await run(page)).done).toEqual(['motor', 'escape']);
    await expect(page.locator('.mission-title')).toContainText('3 / 7');
  });
});

test.describe('Cierre: around the mission', () => {
  const settled = page =>
    page.waitForFunction(() => document.getElementById('stage')?.classList.contains('ready'), null, {
      timeout: 60_000,
    });

  /** The named pieces of the HUD fit the screen and none covers another. */
  const apart = async (page, width, mission, names) => {
    const boxes = await page.evaluate(
      names =>
        names.map(name => {
          const { left, right, top, bottom } = document.querySelector(name).getBoundingClientRect();
          return { name, left, right, top, bottom };
        }),
      names,
    );
    for (const [i, a] of boxes.entries()) {
      expect(a.left, `${mission} ${a.name}`).toBeGreaterThanOrEqual(0);
      expect(a.right, `${mission} ${a.name}`).toBeLessThanOrEqual(width);
      for (const b of boxes.slice(i + 1)) {
        const clear = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(clear, `${mission}: ${a.name} over ${b.name}`).toBe(true);
      }
    }
  };

  test('without 3D the final assembly shows its card and the way back', async ({ page }) => {
    await page.goto('/taller/ensamblaje?nogl');
    const image = page.getByRole('img', { name: 'La moto terminada' });
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', /hero-poster-landscape/);
    await expect(page.locator('.mission-static').getByRole('link', { name: 'Volver al banco' })).toBeVisible();
  });

  for (const [width, height] of [
    [390, 844],
    [360, 740],
    [768, 1024],
  ])
    test(`at ${width} px the tools, the message and the bar do not overlap`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height });
      for (const [mission, early] of [
        ['ensamblaje', 'Escape'],
        ['rueda', 'Seguro'],
      ]) {
        await page.goto(`/taller/${mission}`);
        await ready(page);
        await idle(page);
        if (mission === 'ensamblaje') {
          // Every pending block can be grabbed: its start is on the canvas, not under the HUD.
          await page.waitForFunction(
            () =>
              ['direccion', 'rueda', 'motor', 'trasera', 'transmision', 'escape', 'carroceria'].every(id => {
                const [x, y] = window.__mission.partOnScreen(id).start;
                return document.elementFromPoint(x, y)?.tagName === 'CANVAS';
              }),
            null,
            { timeout: 20_000 },
          );
        }
        await expect(page.getByRole('button', { name: 'Pista' })).toBeHidden(); // Guiado already shows it
        await apart(page, width, mission, ['.mission-title', '.mission-tools', '.mission-bar']);
        await page.getByRole('button', { name: 'Reto' }).click();
        await idle(page);
        await expect(page.getByRole('button', { name: 'Pista' })).toBeVisible();
        await page.locator('.mission-chip', { hasText: early }).click();
        await place(page).click();
        await expect(page.locator('.mission-message')).not.toBeEmpty();
        await apart(page, width, mission, ['.mission-title', '.mission-tools', '.mission-message', '.mission-bar']);
      }
    });

  test('finishing brings the whole bike closer and undoing shows the blocks again', async ({ page }) => {
    test.slow();
    await page.goto('/taller/ensamblaje');
    await ready(page);
    // Wheelbase on screen between the assembled places of both wheels.
    const wheelbase = () =>
      page.evaluate(() => {
        const [a, b] = ['rueda', 'trasera'].map(id => window.__mission.nodeOnScreen(id));
        return Math.hypot(a[0] - b[0], a[1] - b[1]);
      });
    for (let step = 0; step < 6; step++) {
      await idle(page);
      await place(page).click();
    }
    await idle(page);
    const playing = await wheelbase();
    await place(page).click();
    await page.waitForFunction(() => window.__mission.run.completed);
    await expect.poll(wheelbase).toBeGreaterThan(playing * 1.15);
    await idle(page);
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect.poll(async () => Math.abs((await wheelbase()) - playing)).toBeLessThan(2);
  });

  test('leaving half assembled gives Explore its own bike back', async ({ page }) => {
    test.slow();
    const errors = collectErrors(page);
    await page.goto('/explorar/chasis');
    await settled(page);
    const state = () => page.evaluate(() => window.__hero());
    let fresh = await state();
    await expect
      .poll(async () => {
        const before = JSON.stringify(fresh);
        await page.waitForTimeout(300);
        fresh = await state();
        return JSON.stringify(fresh) === before;
      })
      .toBe(true);
    await page.getByRole('link', { name: 'Ir al banco' }).click();
    await expect(page).toHaveURL(/\/taller\/ensamblaje$/);
    await ready(page);
    for (let step = 0; step < 2; step++) {
      await idle(page);
      await place(page).click();
    }
    await page.waitForFunction(() => window.__mission.run.done.length === 2);
    expect(await state()).not.toEqual(fresh);
    await page.goBack();
    await expect(page).toHaveURL(/\/explorar\/chasis$/);
    await expect.poll(async () => JSON.stringify(await state()) === JSON.stringify(fresh)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe('Cierre: review fixes', () => {
  const catalog = parseHeroCatalog(
    JSON.parse(readFileSync(new URL('../../assets/runtime/hero-parts.json', import.meta.url), 'utf8')),
  );
  // The frame's parts explode in Explore and never move in a mission.
  const frameParts = [...blockParts(catalog).get('chasis')];

  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    for (const [system, mission] of [
      ['chasis', 'ensamblaje'],
      ['rueda-delantera', 'rueda'],
    ])
      test(`entering ${mission} from Explore gathers the exploded bike instead of cutting`, async ({ page }) => {
        test.slow();
        await page.setViewportSize({ width: 480, height: 400 });
        await page.goto(`/explorar/${system}`);
        await page.waitForFunction(() => document.getElementById('stage')?.classList.contains('ready'), null, {
          timeout: 60_000,
        });
        await page.evaluate(parts => {
          const spread = () => {
            const { offsets } = window.__hero();
            return parts.reduce((sum, i) => sum + Math.hypot(...offsets.slice(i * 4, i * 4 + 3)), 0);
          };
          // Software GL may draw one frame in the whole gather: slow the clock the animation reads.
          const now = performance.now.bind(performance);
          const from = now();
          performance.now = () => from + (now() - from) / 8;
          window.__exploded = spread();
          window.__gather = [];
          const sample = () => {
            if (window.__mission) window.__gather.push(spread() / window.__exploded);
            if (window.__mission?.phase !== 'playing') requestAnimationFrame(sample);
          };
          sample();
        }, frameParts);
        expect(await page.evaluate(() => window.__exploded)).toBeGreaterThan(0.1);
        await page.getByRole('link', { name: 'Ir al banco' }).click();
        await ready(page);
        const gather = await page.evaluate(() => window.__gather);
        expect(gather.filter(share => share > 0.05 && share < 0.95).length).toBeGreaterThan(0);
        expect(gather.at(-1)).toBeLessThan(0.001);
        // It only ever closes: no jump back to the exploded pose.
        for (let i = 1; i < gather.length; i++) expect(gather[i]).toBeLessThanOrEqual(gather[i - 1] + 1e-6);
      });
  });

  test('a tap off the centre of a block selects it, and a drag from there keeps the grip', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/taller/ensamblaje');
    await ready(page);
    await idle(page);
    await page.waitForTimeout(500);
    // The point of the block nearest to where it has to go.
    const { grip, points } = await page.evaluate(() => {
      const { points, start, end } = window.__mission.partOnScreen('trasera');
      let grip = null;
      for (let x = start[0] - 90; x < start[0] + 90; x += 4)
        for (let y = start[1] - 90; y < start[1] + 90; y += 4) {
          const distance = Math.hypot(x - end[0], y - end[1]);
          if ((!grip || distance < grip.distance) && window.__mission.nodeUnder([x, y]) === 'trasera')
            grip = { at: [x, y], distance };
        }
      return { grip: grip.at, points: points.map(({ point }) => point) };
    });
    await page.mouse.click(grip[0], grip[1]);
    await idle(page);
    expect(await run(page)).toMatchObject({ attempts: 0, done: [] });
    await expect(page.locator('.mission-chip', { hasText: 'R. trasera' })).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(grip[0], grip[1]);
    await page.mouse.down();
    for (const [x, y] of points.slice(1))
      await page.mouse.move(grip[0] + x - points[0][0], grip[1] + y - points[0][1], { steps: 3 });
    await page.mouse.up();
    await page.waitForFunction(() => window.__mission.run.done.length === 1);
    expect(await run(page)).toMatchObject({ attempts: 1, done: ['trasera'] });
  });
});
