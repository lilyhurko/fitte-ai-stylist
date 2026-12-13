const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveMatchedItems } = require("../services/clothingMatchService");

const shirt = { name: "Biała koszula", category: "Góra", color: "biały" };
const match = (items) =>
  resolveMatchedItems("Biała koszula, czarne spodnie, czarne buty", items)
    .items;

test("bez znacznika UBRANIA zachowuje trzy różne identyfikatory Prisma", () => {
  const clothes = [
    { ...shirt, id: "1" },
    { id: "2", name: "Czarne spodnie", category: "Dół", color: "czarny" },
    { id: "3", name: "Czarne buty", category: "Obuwie", color: "czarny" },
  ];
  assert.deepEqual(match(clothes), clothes);
});

test("pomija rekordy bez użytecznego identyfikatora i korzysta z _id", () => {
  const valid = { ...shirt, id: null, _id: "a" };
  assert.deepEqual(match([shirt, { ...shirt, id: " " }, valid]), [valid]);
  assert.deepEqual(match([shirt]), []);
});

test("zachowuje różne identyfikatory pomimo tej samej nazwy", () => {
  const clothes = [
    { ...shirt, id: "a" },
    { ...shirt, id: "b" },
  ];
  assert.deepEqual(match(clothes), clothes);
});

test("usuwa powtórzenia identyfikatora między id i _id przed limitem trzech", () => {
  const first = { ...shirt, id: "a" };
  const second = { ...shirt, _id: "b" };
  const third = { ...shirt, _id: "c" };
  assert.deepEqual(
    match([
      first,
      { ...shirt, _id: "a" },
      second,
      third,
      { ...shirt, id: "d" },
    ]),
    [first, second, third],
  );
});
