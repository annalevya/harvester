import { createCanvas, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drawPlotCrop } from '../src/render/farm';
import { drawBackdrop, drawBuilding } from '../src/render/scenery';
import { cropSkin } from '../src/render/sprites';

/**
 * Sprites PNG à la place des dessins vectoriels (docs/05-pipeline-assets.md).
 *
 * Le dépôt ne livre aucun sprite : sans ce fichier, le chemin « image » du
 * rendu ne tournerait jamais en test. On remplace donc `sprite()` par une
 * table d'images unies, et on vérifie ce qu'un sprite ne sait pas faire seul :
 * se faner, porter une mutation, laisser passer le ciel de la météo.
 */
const fake = vi.hoisted(() => ({ images: new Map<string, unknown>() }));

vi.mock('../src/render/sprites', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/render/sprites')>();
  return {
    ...original,
    sprite: (category: string, name: string) => Promise.resolve(fake.images.get(`${category}/${name}`)),
  };
});

async function solid(color: string, width = 64, height = 64): Promise<Image> {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return loadImage(await canvas.encode('png'));
}

/** Carré de couleur au milieu d'une image transparente, comme un vrai sprite. */
async function framed(color: string): Promise<Image> {
  const canvas = createCanvas(64, 64);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(16, 16, 32, 32);
  return loadImage(await canvas.encode('png'));
}

function pixel(ctx: SKRSContext2D, x: number, y: number): { r: number; g: number; b: number; a: number } {
  const [r, g, b, a] = ctx.getImageData(x, y, 1, 1).data;
  return { r: r!, g: g!, b: b!, a: a! };
}

function blank(size = 200): SKRSContext2D {
  return createCanvas(size, size).getContext('2d');
}

beforeEach(() => {
  fake.images.clear();
});

describe('prairie de saison', () => {
  it("sans fichier, ne dessine rien et laisse l'appelant poser l'herbe", async () => {
    const ctx = blank();
    expect(await drawBackdrop(ctx, 200, 60, 200, 'summer')).toBe(false);
    expect(pixel(ctx, 100, 150).a).toBe(0);
  });

  it('cale sa lisière sur la hauteur demandée et couvre jusqu’en bas', async () => {
    // 100 px de haut, lisière à 25 % : 25 rangées transparentes, puis la prairie.
    const canvas = createCanvas(120, 100);
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#2f6fdf';
    paint.fillRect(0, 25, 120, 75);
    fake.images.set('scenery/summer', await loadImage(await canvas.encode('png')));
    const ctx = blank();
    expect(await drawBackdrop(ctx, 200, 60, 200, 'summer')).toBe(true);
    expect(pixel(ctx, 100, 56).a).toBe(0);
    expect(pixel(ctx, 100, 64)).toMatchObject({ r: 0x2f, g: 0x6f, b: 0xdf, a: 255 });
    expect(pixel(ctx, 100, 199)).toMatchObject({ r: 0x2f, g: 0x6f, b: 0xdf, a: 255 });
  });
});

describe('bâtiment', () => {
  it("pose le sprite reçu à la place du dessin", async () => {
    const ctx = blank();
    drawBuilding(ctx, 'brewery', 20, 20, 100, await solid('#d23c3c'));
    expect(pixel(ctx, 70, 70)).toMatchObject({ r: 0xd2, g: 0x3c, b: 0x3c });
  });
});

describe('culture en sprite', () => {
  const base = {
    x: 50,
    y: 50,
    size: 100,
    stage: 5,
    skin: cropSkin(undefined),
    ready: true,
    seed: 1,
  };

  it('saine : le sprite tel quel', async () => {
    const ctx = blank();
    drawPlotCrop(ctx, { ...base, withered: false, mutation: 'none', image: await solid('#3c9a3c') });
    expect(pixel(ctx, 100, 100)).toMatchObject({ r: 0x3c, g: 0x9a, b: 0x3c });
  });

  it('fanée : teintée de brun, sinon une culture perdue paraîtrait saine', async () => {
    const ctx = blank();
    drawPlotCrop(ctx, { ...base, withered: true, mutation: 'none', image: await solid('#3c9a3c') });
    const { r, g, a } = pixel(ctx, 100, 100);
    expect(a).toBe(255);
    expect(r).toBeGreaterThan(g);
  });

  it('fanée : le transparent du sprite reste transparent', async () => {
    const ctx = blank();
    drawPlotCrop(ctx, { ...base, withered: true, mutation: 'none', image: await framed('#3c9a3c') });
    expect(pixel(ctx, 60, 60).a).toBe(0);
    expect(pixel(ctx, 100, 100).a).toBe(255);
  });

  it('géante : dépasse de sa planche vers le haut, comme la silhouette', async () => {
    const ctx = blank();
    drawPlotCrop(ctx, { ...base, withered: false, mutation: 'giant', image: await solid('#3c9a3c') });
    expect(pixel(ctx, 100, 40).a).toBe(255);
  });

  it('irisée : un liseré autour du sprite', async () => {
    const ctx = blank();
    drawPlotCrop(ctx, { ...base, withered: false, mutation: 'rainbow', image: await framed('#3c9a3c') });
    // Le carré vert occupe 75..125 : le liseré l'entoure, le reste est vide.
    expect(pixel(ctx, 100, 100)).toMatchObject({ r: 0x3c, g: 0x9a, b: 0x3c });
    expect(pixel(ctx, 73, 100).a).toBeGreaterThan(0);
    expect(pixel(ctx, 60, 100).a).toBe(0);
  });
});
