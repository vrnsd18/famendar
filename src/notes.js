import { AppError, today } from './util.js';
import { getHousehold, requireHousehold } from './settings.js';

const localDay = (household) => today(household.place.timeZone);

// Runs just after every hour, so a note that "clears tonight" is erased just after midnight in any time zone.
export async function eraseOldNotes(env) {
  const household = await getHousehold(env);
  if (household) await env.DB.prepare('DELETE FROM notes WHERE keep = 0 AND day < ?').bind(localDay(household)).run();
}

// The date check also hides an old note in the time before it is erased.
export async function getNotes(env) {
  const household = await requireHousehold(env);
  const { results } = await env.DB.prepare('SELECT who, text, keep FROM notes WHERE keep = 1 OR day = ?').bind(localDay(household)).all();
  return Object.fromEntries(results.map((r) => [r.who, { text: r.text, keep: !!r.keep }]));
}

export async function setNote(env, who, input) {
  const household = await requireHousehold(env);
  if (!household.people.some((p) => p.id === who)) throw new AppError(400, 'Choose whose note this is');
  const text = String(input.text || '').trim();
  if (text.length > 500) throw new AppError(400, 'That note is too long');
  if (!text) return void await env.DB.prepare('DELETE FROM notes WHERE who = ?').bind(who).run();
  await env.DB.prepare('INSERT INTO notes (who, text, keep, day) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(who) DO UPDATE SET text = ?2, keep = ?3, day = ?4')
    .bind(who, text, input.keep ? 1 : 0, localDay(household)).run();
}
