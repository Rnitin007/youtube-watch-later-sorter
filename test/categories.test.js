const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/categories.js');
const { classify, names } = globalThis.YtSorterCategories;

const cases = [
  ['Easy Chicken Biryani Recipe', 'Cooking & Food'],
  ['10 Minute Home Ab Workout', 'Fitness & Grooming'],
  ['Learn React With This One Project', 'Web Dev'],
  ['Redis will finally make sense after this video', 'System Design & DevOps'],
  ['How to build Claude Skills', 'AI'],
  ['Stock Market 101', 'Money & Business'],
  ['5 Boring Businesses Worth Starting', 'Money & Business'],
];
for (const [title, playlist] of cases) {
  test(`sorts "${title}" into ${playlist}`, () => assert.equal(classify({ title }).playlist, playlist));
}

test('matches whole words only', () => {
  assert.equal(classify({ title: 'He said it would rain' }).playlist, 'Misc');
});

test('uses tags when the title says nothing, and asks for a check', () => {
  assert.deepEqual(classify({ title: 'You will love this', tags: ['pasta recipe', 'cooking'] }), { playlist: 'Cooking & Food', sure: false });
});

test('falls back to the YouTube category, then Misc', () => {
  assert.deepEqual(classify({ title: 'Untitled', category: 'Music' }), { playlist: 'Music', sure: false });
  assert.deepEqual(classify({ title: 'Untitled', category: 'Education' }), { playlist: 'Misc', sure: false });
  assert.ok(names.includes('Misc'));
});
