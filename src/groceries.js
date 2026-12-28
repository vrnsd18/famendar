import { AppError } from './util.js';

const MAX = 200;

export async function getGroceries(env) {
  const { results } = await env.DB.prepare('SELECT id, name FROM groceries WHERE got = 0 ORDER BY id').all();
  return { items: results };
}

export async function addGrocery(env, input) {
  const name = String(input || '').trim();
  if (!name) throw new AppError(400, 'Type an item first');
  if (name.length > 100) throw new AppError(400, 'That item is too long');
  const { items } = await getGroceries(env);
  if (items.some((i) => i.name.toLowerCase() === name.toLowerCase())) return { message: 'Already on the list' };
  if (items.length >= MAX) throw new AppError(400, 'The list is full');
  await env.DB.prepare('INSERT INTO groceries (name) VALUES (?)').bind(name).run();
  return { message: 'Added' };
}

// A removed item is only marked, so a wrong tap can be undone. The hourly timer erases it for good.
export async function markGrocery(env, id, got) {
  const { meta } = await env.DB.prepare('UPDATE groceries SET got = ? WHERE id = ?').bind(got ? 1 : 0, Number(id) || 0).run();
  if (!meta.changes) throw new AppError(404, 'That item is already gone');
}

export const eraseGotGroceries = (env) => env.DB.prepare('DELETE FROM groceries WHERE got = 1').run();
