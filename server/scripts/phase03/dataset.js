const { createHash } = require("node:crypto");
const base = require("../scenarios-v1.json");
const version = "phase03-v1";
const seed = "fitte-031";
const pick = (list, key) =>
  list[
    createHash("sha256")
      .update(seed + ":" + key)
      .digest()
      .readUInt32BE(0) % list.length
  ];
const styles = [
  "Minimalizm",
  "Classic",
  "Casual",
  "Sport",
  "Chic",
  "Streetwear",
  "Romantic",
];
const colors = ["czarny", "biały", "granatowy", "beżowy", "kremowy", "szary"];
const profile = (style, color) => ({
  styleWeights: { [style]: 1.5 },
  colorWeights: { [color]: 1.4 },
});
const profiles = {
  minimal: profile("Minimalizm", "czarny"),
  elegant: profile("Classic", "granatowy"),
  casual: profile("Casual", "biały"),
  sporty: profile("Sport", "szary"),
  mixed: {
    styleWeights: { Classic: 1.3, Casual: 1.2, Sport: 0.8, Chic: 1.1 },
    colorWeights: { biały: 1.2, czarny: 1.1 },
  },
  coldStart: { styleWeights: {}, colorWeights: {} },
};
const categories = ["Góra", "Dół", "Obuwie", "Sukienki", "Okrycia wierzchnie"];
const names = [
  ["Koszulka", "Koszula", "Sweter"],
  ["Spódnica", "Jeansy", "Spodnie"],
  ["Sandały", "Sneakersy", "Botki"],
  ["Sukienka", "Sukienka", "Sukienka"],
  ["Kurtka", "Kurtka", "Płaszcz"],
];
const wardrobes = {};
const clothes = [];
for (const [size, counts] of Object.entries({
  16: [5, 3, 3, 4, 1],
  40: [14, 8, 4, 13, 1],
  100: [38, 18, 5, 38, 1],
})) {
  counts.forEach((count, k) => {
    for (
      let i = clothes.filter((c) => c.category === categories[k]).length;
      i < count;
      i++
    ) {
      const id = "g" + clothes.length;
      const t = k === 4 ? 2 : i % 3;
      clothes.push({
        id,
        category: categories[k],
        name: names[k][t] + " " + id,
        style: pick(styles, id + "-style"),
        color: pick(colors, id + "-color"),
        warmthLevel: [1, 3, 5][t],
        seasons: [["SUMMER"], ["ALL_SEASON"], ["WINTER"]][t],
        materials: [k === 2 ? "LEATHER" : ["COTTON", "POLYESTER", "WOOL"][t]],
        waterResistance: ["NONE", "WATER_REPELLENT", "WATERPROOF"][t],
      });
    }
  });
  wardrobes[size] = clothes.slice();
}
const small = wardrobes[16];
wardrobes.summer = small.map((c) => ({
  ...c,
  warmthLevel: 1,
  seasons: ["SUMMER"],
  materials: ["COTTON"],
  waterResistance: "NONE",
}));
wardrobes.noShoes = small.filter((c) => c.category !== "Obuwie");
wardrobes.noBase = wardrobes[40].filter((c) =>
  ["Obuwie", "Dół", "Okrycia wierzchnie"].includes(c.category),
);
const weather = Object.fromEntries(
  ["mild", "heat", "cold", "rain", "snow", "wind"].map((id, i) => [
    id,
    base.scenarios[[0, 2, 4, 3, 5, 6][i]].weather,
  ]),
);
weather.heat = { ...weather.heat, temperatureC: 39, apparentTemperatureC: 43 };
const occasions = {
  work: ["Praca", null],
  date: ["Randka", null],
  casual: ["Casual", null],
  formal: ["Praca", { occasion: "Praca", formality: "Formal" }],
};
module.exports = { version, seed, profiles, wardrobes, weather, occasions };
