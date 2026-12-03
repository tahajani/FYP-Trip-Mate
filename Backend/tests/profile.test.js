const { tripRow, matchBetween, sharedGroupCount } = require('../services/profile');

test('tripRow counts places and keeps the group name', () => {
  const r = tripRow({ _id: 't1', type: 'group', groupId: 'g1', regionSlug: 'lahore', dayCount: 2, days: [{ places: [{}, {}] }, { places: [{}] }] }, 'Uni friends');
  expect(r).toMatchObject({ id: 't1', groupName: 'Uni friends', placeCount: 3, dayCount: 2 });
});

test('matchBetween uses the companion score and marks a companion at 60% or more', () => {
  const me = { id: 'a', interests: ['history_heritage', 'religious'] };
  const twin = { id: 'b', interests: ['history_heritage', 'religious'] };
  const other = { id: 'c', interests: ['shopping_markets'] };
  const all = [me, twin, other];
  expect(matchBetween(me, twin, all)).toMatchObject({ score: 1, isCompanion: true, sharedInterests: ['history_heritage', 'religious'] });
  expect(matchBetween(me, other, all)).toMatchObject({ score: 0, isCompanion: false });
  expect(matchBetween(me, { id: 'd', interests: [] }, all)).toBeNull();
});

test('sharedGroupCount counts groups where both are accepted', () => {
  const groups = [
    { members: [{ userId: 'a', status: 'accepted' }, { userId: 'b', status: 'accepted' }] },
    { members: [{ userId: 'a', status: 'accepted' }, { userId: 'b', status: 'pending' }] },
  ];
  expect(sharedGroupCount(groups, 'a', 'b')).toBe(1);
});
