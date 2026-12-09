import { join } from "node:path";
import { createFakeAuth, DEFAULT_DEV_USER_ID } from "../auth/fake.ts";
import type { Config } from "../config.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import { createLedger } from "../ledger/index.ts";
import { localHarbourStaff, localHarbourWriter } from "../harbour/index.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { localStaffModel } from "../staff/index.ts";
import { createDiskStorage } from "../providers/storage.ts";
import { buildStoryRuntime } from "./story-runtime.ts";
import { localAtelier } from "./local-atelier.ts";
import { localQuiz } from "./local-quiz.ts";
import { localMinigame } from "./local-minigame.ts";

/**
 * ローカルの試用。staffDelayMs は、模擬の社員が1回の呼び出しで待つ時間（話す画面で途中を見て、口を挟み、
 * 止められるように。T-099）。試験では0にする。
 */
export async function buildLocalStory(config: Config, db: Db, root: string, { staffDelayMs = 1200 } = {}) {
  const userId = DEFAULT_DEV_USER_ID;
  const at = new Date().toISOString();
  await db.query(
    "insert into users (id,google_sub,display_name,created_at) values ($1,'local-preview','試用利用者',$2) on conflict (id) do nothing",
    [userId, at],
  );
  await db.query(
    "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,$4) on conflict do nothing",
    [userId, config.consent.version, config.consent.countries, at],
  );
  const ledger = createLedger({
    db,
    now: () => new Date(),
    async appendWalletChanged(tx, id, event) {
      await appendEvent(tx, id, new Date().toISOString(), event);
    },
  });
  if (!(await db.query("select 1 from energy_ledger where user_id = $1", [userId])).length) {
    await ledger.changeEnergy(userId, "local-preview-welcome", {
      kind: "grant_gift",
      ref: "local-preview-welcome",
      milliEnergy: 20_000,
    });
  }
  const ports = createFakePorts({ delayMs: 250 });
  // 社員（T-096、T-098）は模擬の社員が答える。外部のAIは呼ばない。
  ports.text.house = localStaffModel(
    localHarbourStaff(localHarbourWriter(localAtelier(localMinigame(localQuiz(ports.text.house))))),
    0,
    staffDelayMs,
  );
  ports.storage = createDiskStorage(join(root, "media"));
  const fake = createFakeAuth(config.env);
  return buildStoryRuntime({
    config,
    db,
    ledger,
    ports,
    officeProduction: true,
    reviewMode: "local",
    harbour: true,
    prices: { story: { standard: 2000 } },
    models: { text: "local-preview", image: "local-preview" },
    quote: () => ({
      userCapMicroUsd: 1000,
      globalCapMicroUsd: 1000,
      estimateMicroUsd: 0,
      reserveMilliEnergy: 0,
      milliYenPerUsd: 150_000,
      markupPermille: 1000,
    }),
    auth: {
      ...fake,
      async register(app) {
        app.get("/api/auth/entry", async (request) => ({
          step: (await fake.authenticate(request))?.userId === userId ? "ready" : "login",
          available: false,
        }));
        app.post("/api/auth/logout", async (_request, reply) => reply.code(204).send());
      },
    },
  });
}
