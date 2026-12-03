const { optimizeOrder } = require('../services/optimizeDay');

// places on a line at 0, 10, 20, 30 minutes apart, given in a bad order: 0, 30, 10, 20
const pos = [0, 30, 10, 20];
const D = pos.map((a) => pos.map((b) => Math.abs(a - b)));

test('finds the shortest visiting order and reports the saving', () => {
  const r = optimizeOrder(D);
  expect(r.changed).toBe(true);
  expect(r.before).toBe(30 + 20 + 10);
  expect(r.after).toBe(30);
  expect(r.method).toBe('held-karp');
  expect(r.order.map((i) => pos[i])).toEqual(expect.arrayContaining([0, 10, 20, 30]));
  const visits = r.order.map((i) => pos[i]);
  expect(Math.abs(visits[0] - visits[3])).toBe(30); // it walks the line end to end
});

test('an order that is already best is kept, and tiny days are left alone', () => {
  const line = [0, 10, 20].map((a, _, arr) => arr.map((b) => Math.abs(a - b)));
  expect(optimizeOrder(line)).toMatchObject({ changed: false, after: 20 });
  expect(optimizeOrder([[0, 5], [5, 0]])).toMatchObject({ changed: false, method: 'none' });
  expect(optimizeOrder([])).toMatchObject({ changed: false, before: 0 });
});
