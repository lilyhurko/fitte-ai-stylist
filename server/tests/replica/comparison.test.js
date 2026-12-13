const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { createServer } = require("node:net");
const jwt = require("jsonwebtoken");

let prisma, db, server, dir, base, testWeather;
before(async () => {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const host = "127.0.0.1:" + probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  dir = mkdtempSync(join(tmpdir(), "fitte-replica-"));
  const rs = "test" + randomUUID().replaceAll("-", "");
  db = spawn(
    "mongod",
    [
      "--dbpath",
      dir,
      "--port",
      host.split(":")[1],
      "--bind_ip",
      "127.0.0.1",
      "--replSet",
      rs,
      "--nounixsocket",
      "--oplogSize",
      "50",
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("MongoDB timeout")), 15000);
    db.once("error", reject);
    db.once("exit", () => {
      clearTimeout(timer);
      reject(new Error("MongoDB stopped"));
    });
    db.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("Waiting for connections")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  const { PrismaClient } = require("@prisma/client");
  const admin = new PrismaClient({
    datasourceUrl:
      "mongodb://" +
      host +
      "/admin?directConnection=true&serverSelectionTimeoutMS=5000",
  });
  try {
    await admin.$runCommandRaw({
      replSetInitiate: { _id: rs, members: [{ _id: 0, host }] },
    });
    const deadline = Date.now() + 15000;
    while (!(await admin.$runCommandRaw({ hello: 1 })).isWritablePrimary) {
      assert.ok(Date.now() < deadline, "Brak węzła podstawowego");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  } finally {
    await admin.$disconnect();
  }
  Object.assign(process.env, {
    DATABASE_URL: "mongodb://" + host + "/fitte-test?replicaSet=" + rs,
    JWT_SECRET: randomUUID(),
    NODE_ENV: "test",
    E2E_MODE: "true",
    ALLOWED_ORIGINS: "http://localhost",
    GEMINI_API_KEY: "test",
    GROQ_API_KEY: "test",
    AI_SERVICE_TOKEN: "test",
    CLOUDINARY_CLOUD_NAME: "test",
    CLOUDINARY_API_KEY: "test",
    CLOUDINARY_API_SECRET: "test",
  });
  ({ prisma } = require("../../config/prisma"));
  const weatherService = require("../../services/weatherService");
  const liveWeather = weatherService.getLiveWeatherContext;
  weatherService.getLiveWeatherContext = (...args) =>
    testWeather ?? liveWeather(...args);
  const { app } = require("../../app");
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/api";
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma?.$disconnect();
  if (db?.pid && db.exitCode === null && !db.signalCode) {
    const ended = once(db, "exit");
    db.kill("SIGTERM");
    await ended;
  }
  if (dir) rmSync(dir, { recursive: true, force: true });
});

async function request(userId, path, data, method = data ? "POST" : "GET") {
  const token = jwt.sign({ userId, sessionVersion: 0 }, process.env.JWT_SECRET);
  const response = await fetch(base + path, {
    method,
    headers: {
      Cookie: "fitte_session=" + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  return { status: response.status, body: await response.json() };
}
const user = () =>
  prisma.user.create({
    data: {
      email: randomUUID() + "@example.test",
      name: "Test",
      password: "test",
    },
  });
async function seedWardrobe() {
  const { id: userId } = await user();
  const clothes = [];
  for (const [category, name] of [
    ["Góra", "Koszula"],
    ["Dół", "Spodnie"],
    ["Obuwie", "Buty"],
  ]) {
    clothes.push(
      await prisma.cloth.create({
        data: {
          userId,
          category,
          name: name + (category === "Góra" ? " testowa E2E" : " testowe E2E"),
          style: "Classic",
          color: "biały",
        },
      }),
    );
  }
  return { userId, clothes };
}
async function fixture() {
  const { userId, clothes } = await seedWardrobe();
  const { status, body } = await request(userId, "/analyze", {
    query: "Okazja: Praca. Test",
  });
  assert.equal(status, 200, JSON.stringify(body));
  const read = () => prisma.analysis.findUnique({ where: { id: body.id } });
  const analysis = await read();
  const rec = await prisma.outfitRecommendation.findFirstOrThrow({
    where: { analysisId: body.id },
  });
  const vote = (source, feedback = "LIKE", who = userId) =>
    request(who, "/analyze/" + body.id + "/feedback", {
      proposalId: "proposal-" + (analysis.comparisonOrder.indexOf(source) + 1),
      feedback,
    });
  const weights = async () =>
    (await prisma.user.findUnique({ where: { id: userId } })).styleWeights;
  return { userId, clothes, body, analysis, rec, read, vote, weights };
}

test("równoczesne i powtórzone głosy zmieniają wagi dokładnie raz", async () => {
  const { vote, read, weights, userId, rec } = await fixture();
  const replies = await Promise.all(
    Array.from({ length: 6 }, () => vote("fitte")),
  );
  assert.deepEqual(
    replies.map((r) => r.status),
    Array(6).fill(200),
  );
  assert.equal(
    (
      await request(userId, "/recommendations/" + rec.id + "/feedback", {
        feedback: "LIKE",
      })
    ).status,
    200,
  );
  assert.equal((await vote("fitte", "DISLIKE")).status, 409);
  assert.equal((await weights()).Classic, 1.1);
  assert.equal((await read()).fitteScore, 1);
  assert.equal(
    (await prisma.outfitRecommendation.findUnique({ where: { id: rec.id } }))
      .status,
    "LIKED",
  );
});
test("konflikt ocen dla każdego źródła ma jednego zwycięzcę", async () => {
  const { vote, read, weights } = await fixture();
  for (const source of ["gemini", "groq", "fitte"]) {
    const replies = await Promise.all([vote(source), vote(source, "DISLIKE")]);
    assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
    const liked = replies[0].status === 200;
    assert.equal((await read())[source + "Score"], liked ? 1 : 0);
    assert.equal((await vote(source, liked ? "LIKE" : "DISLIKE")).status, 200);
    if (source === "fitte")
      assert.equal((await weights()).Classic, liked ? 1.1 : 0.9);
  }
});
test("własność, powiązanie i zakaz wskazania modelu", async () => {
  const { userId, rec, body, vote, weights, read } = await fixture();
  const other = await user();
  const wrong = await prisma.analysis.create({
    data: { userId, query: "inna" },
  });
  const url = "/recommendations/" + rec.id + "/feedback";
  assert.equal(
    (await request(userId, url, { feedback: "LIKE", analysisId: wrong.id }))
      .status,
    409,
  );
  assert.equal(
    (await request(other.id, url, { feedback: "LIKE" })).status,
    404,
  );
  assert.equal((await vote("groq", "LIKE", other.id)).status, 404);
  assert.equal(
    (
      await request(userId, "/analyze/" + body.id + "/feedback", {
        modelType: "groq",
        feedback: "LIKE",
      })
    ).status,
    409,
  );
  assert.equal(await weights(), null);
  assert.equal((await read()).fitteScore, null);
});
test("zapis i historia nie ujawniają źródeł, zmiana nazwy i usunięcie nie zmieniają zestawu", async () => {
  const { userId, body, analysis, clothes, vote, weights } = await fixture();
  assert.ok(
    body.anonymousComparisons.every((p) => p.suitability.status === "SUITABLE"),
  );
  assert.equal(
    analysis.comparisonSnapshot.metrics.fitte.model,
    "fitte-v2.12-outfit-suitability",
  );
  assert.match(analysis.geminiResponse, /Gemini/);
  assert.match(analysis.groqResponse, /GPT-OSS/);
  assert.equal(
    analysis.comparisonSnapshot.metrics.fitte.estimatedCostUsd,
    null,
  );
  for (const source of analysis.comparisonOrder)
    assert.ok(analysis.comparisonSnapshot.metrics[source].durationMs >= 0);
  assert.doesNotMatch(
    JSON.stringify(body),
    /gemini|groq|fitte|gpt-oss|czas:|UBRANIA:|durationMs|comparisonOrder|feedbackType|recommendationId/i,
  );
  assert.equal(body.anonymousComparisons.length, 3);
  for (const p of body.anonymousComparisons) assert.equal(p.items.length, 3);
  const { createUserDataExport } = require("../../services/dataExportService");
  const exported = await createUserDataExport(userId);
  assert.deepEqual(exported.recommendations, []);
  assert.deepEqual(JSON.parse(JSON.stringify(exported.analyses)), [body]);
  await prisma.cloth.update({
    where: { id: clothes[0].id },
    data: { name: "zmiana", style: "Boho" },
  });
  assert.equal(
    (await request(userId, "/wardrobe/" + clothes[1].id, undefined, "DELETE"))
      .status,
    200,
  );
  assert.equal(
    await prisma.cloth.findUnique({ where: { id: clothes[1].id } }),
    null,
  );
  const stored = await prisma.outfitRecommendation.findFirstOrThrow({
    where: { analysisId: body.id },
  });
  assert.ok(stored.clothIds.includes(clothes[1].id));
  assert.deepEqual((await request(userId, "/history")).body, [body]);
  assert.equal((await vote("fitte")).status, 200);
  assert.deepEqual(await weights(), { Classic: 1.1 });
});
test("starsza historia i wycofanie transakcji po braku ubrań", async () => {
  const { id: userId } = await user();
  const a = await prisma.analysis.create({
    data: { userId, query: "test", geminiResponse: "Opis (Czas: 35ms)" },
  });
  const r = await prisma.outfitRecommendation.create({
    data: {
      userId,
      analysisId: a.id,
      clothIds: [],
      score: 1,
      scoreDetails: {},
      explanation: "test",
    },
  });
  const history = await request(userId, "/history");
  assert.equal(history.body[0].provenance, "legacy-reconstructed");
  assert.equal(history.body[0].anonymousComparisons[0].response, "Opis");
  assert.equal(
    (
      await request(userId, "/recommendations/" + r.id + "/feedback", {
        feedback: "LIKE",
      })
    ).status,
    409,
  );
  assert.equal(
    (await prisma.outfitRecommendation.findUnique({ where: { id: r.id } }))
      .status,
    "PENDING",
  );
  assert.equal(
    (await prisma.analysis.findUnique({ where: { id: a.id } })).fitteScore,
    null,
  );
});

test("dwie różne rekomendacje tego samego użytkownika nie tracą aktualizacji wag", async () => {
  const { userId, vote, weights } = await fixture();
  const second = await request(userId, "/analyze", {
    query: "Okazja: Praca. Druga",
  });
  const rec = await prisma.outfitRecommendation.findFirstOrThrow({
    where: { analysisId: second.body.id, userId },
  });
  const replies = await Promise.all([
    vote("fitte"),
    request(userId, "/recommendations/" + rec.id + "/feedback", {
      feedback: "LIKE",
    }),
  ]);
  assert.deepEqual(
    replies.map((r) => r.status),
    [200, 200],
  );
  assert.equal((await weights()).Classic, 1.195);
  const u = await prisma.user.findUnique({ where: { id: userId } });
  assert.equal(u.colorWeights["biały"], 1.195);
});

test("brak zestawu wyklucza głosowanie, anonimowy widok nie zawiera przyczyny specyficznej dla silnika", async () => {
  const { id: userId } = await user();
  const { body, status } = await request(userId, "/analyze", {
    query: "Okazja: Praca. Pusto",
  });
  assert.equal(status, 200);
  const missing = body.anonymousComparisons.find((p) => !p.response);
  assert.ok(missing);
  assert.ok(
    body.anonymousComparisons.every(
      (p) => p.suitability.status === "UNAVAILABLE" && !p.response,
    ),
  );
  assert.equal(
    (
      await request(userId, "/analyze/" + body.id + "/feedback", {
        proposalId: missing.id,
        feedback: "LIKE",
      })
    ).status,
    409,
  );
});

for (const expected of ["PARTIAL", "UNSUITABLE"]) {
  test(
    "Ocena " +
      expected +
      " zachowuje przyczynę w historii i wyklucza zmianę wag",
    async (t) => {
      const { userId, clothes } = await seedWardrobe();
      if (expected === "PARTIAL") {
        await prisma.cloth.delete({ where: { id: clothes[2].id } });
      } else {
        testWeather = require("../../scripts/phase03/dataset").weather.snow;
        t.after(() => {
          testWeather = undefined;
        });
        await prisma.cloth.updateMany({
          where: { userId },
          data: { warmthLevel: 1, waterResistance: "NONE" },
        });
      }
      const { status, body } = await request(userId, "/analyze", {
        query: "Okazja: Praca. Test",
      });
      assert.equal(status, 200);
      assert.doesNotMatch(
        JSON.stringify(body),
        /gemini|groq|fitte|gpt-oss|czas:|UBRANIA:|durationMs|comparisonOrder|feedbackType|recommendationId/i,
      );
      assert.equal(body.anonymousComparisons.length, 3);
      for (const p of body.anonymousComparisons) {
        assert.equal(p.suitability.status, expected);
        assert.ok(p.suitability.reasons.length);
        assert.equal(p.response, "");
        assert.equal(p.items.length, expected === "PARTIAL" ? 2 : 0);
        assert.equal(
          (
            await request(userId, "/analyze/" + body.id + "/feedback", {
              feedback: "LIKE",
              proposalId: p.id,
            })
          ).status,
          409,
        );
      }
      assert.equal(
        await prisma.outfitRecommendation.count({ where: { userId } }),
        0,
      );
      const u = await prisma.user.findUnique({ where: { id: userId } });
      assert.equal(u.styleWeights, null);
      assert.equal(u.colorWeights, null);
      await prisma.cloth.deleteMany({ where: { userId } });
      assert.deepEqual((await request(userId, "/history")).body, [body]);
    },
  );
}
if (process.env.FITTE_TEST_CLIENT_DIST) {
  test("Chromium wyświetla trzy anonimowe karty i wysyła głos według pozycji", async () => {
    const { chromium } = require("playwright");
    const { userId } = await seedWardrobe();
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ serviceWorkers: "block" });
      page.setDefaultTimeout(7000);
      const token = jwt.sign(
        { userId, sessionVersion: 0 },
        process.env.JWT_SECRET,
      );
      await page.route("**/*", async (route) => {
        const req = route.request();
        const { origin, pathname } = new URL(req.url());
        if (origin !== "http://localhost") return route.abort();
        if (pathname.startsWith("/api/")) {
          const response = await fetch(base + pathname.slice(4), {
            method: req.method(),
            headers: {
              Cookie: "fitte_session=" + token,
              "Content-Type": "application/json",
            },
            body: req.postData(),
          });
          return route.fulfill({
            status: response.status,
            contentType: "application/json",
            body: await response.text(),
          });
        }
        if (pathname !== "/" && !pathname.startsWith("/assets/"))
          return route.abort();
        return route.fulfill({
          path: join(
            process.env.FITTE_TEST_CLIENT_DIST,
            pathname === "/" ? "index.html" : pathname,
          ),
        });
      });
      await page.goto("http://localhost/");
      await page.getByRole("button", { name: "Generuj propozycje" }).click();
      const cards = page.getByRole("article");
      await cards.nth(2).waitFor();
      assert.equal(await cards.count(), 3);
      for (const card of await cards.all()) {
        assert.doesNotMatch(
          await card.innerText(),
          /gemini|groq|fitte|gpt-oss|czas:|UBRANIA:/i,
        );
        assert.equal(await card.getByRole("button").count(), 2);
      }
      const result = page.waitForResponse((r) => r.url().endsWith("/feedback"));
      await page.getByRole("button", { name: "Polub Propozycja A" }).click();
      const response = await result;
      assert.equal(response.status(), 200);
      assert.deepEqual(response.request().postDataJSON(), {
        proposalId: "proposal-1",
        feedback: "LIKE",
      });
      await cards.first().locator("button:disabled").first().waitFor();
      // Oddzielny test renderowania trzech przyczyn bez wywoływania dostawców.
      const { outcome } = require("../../services/suitabilityService");
      const states = [
        outcome("PARTIAL", "SHOES"),
        outcome("UNSUITABLE", "WEATHER"),
        outcome("UNAVAILABLE", "NO_BASE"),
      ];
      await page.route("**/api/analyze", (route) =>
        route.fulfill({
          json: {
            id: "test",
            anonymousComparisons: states.map((suitability, i) => ({
              id: "proposal-" + (i + 1),
              label: "Propozycja " + String.fromCharCode(65 + i),
              response: "",
              items: [],
              suitability,
            })),
          },
        }),
      );
      await page.getByRole("button", { name: "Generuj propozycje" }).click();
      await cards.first().getByRole("status").waitFor();
      for (const [i, state] of states.entries()) {
        assert.ok(
          (await cards.nth(i).getByRole("status").innerText()).includes(
            state.message,
          ),
        );
        assert.equal(await cards.nth(i).locator("button:enabled").count(), 0);
      }
    } finally {
      await browser.close();
    }
  });
}
