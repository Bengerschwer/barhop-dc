// The new-user survey: favorite drink types (ranked), a favorite drink, the price range they usually want
// and what matters most when picking a bar (ranked). Answers go to the app's database (db.js,
// supabase/setup.sql); docs/survey.md shows the team how to read them. Keys match the checks in setup.sql.
import { device, rpc } from './db.js';

export const SURVEY_POINTS = 20; // keep in step with submit_survey() in supabase/setup.sql

export const PRICE_RANGES = [['under6', 'Under $6'], ['6-9', '$6–9'], ['9-12', '$9–12'], ['12-15', '$12–15'], ['15plus', '$15+']];
export const PRIORITIES = [['price', '💸', 'Price'], ['selection', '🍹', 'Selection'], ['vibe', '🎶', 'Vibe']];

// Has this phone answered? Throws if the database is unreachable, or doesn't have the survey yet
// (setup.sql not run again since the survey was added).
export const surveyDone = () => rpc('survey_done', { p_device: device() });

// Send the answers: { drinks: ['beer', ...], favorite, price, priorities: ['vibe', ...] }.
// Resolves to { ok: true, earned, points }.
export const sendSurvey = a => rpc('submit_survey', {
  p_device: device(), p_drinks: a.drinks, p_price_range: a.price, p_priorities: a.priorities,
  p_favorite_drink: a.favorite || null,
});
