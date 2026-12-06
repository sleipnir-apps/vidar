import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../test/helpers/build-app";

interface RawFixture {
  id: string;
  name: string;
  equipment?: string;
  type?: string;
  secondaryMuscles?: string[];
}

function rawExercise(fixture: RawFixture) {
  return {
    id: fixture.id,
    name: fixture.name,
    type: fixture.type ?? "force",
    category: "poitrine",
    body_part: "poitrine",
    equipment: fixture.equipment ?? "Barre",
    instructions: "Consignes.",
    instruction_steps: ["Étape 1."],
    muscle_group: "Pectoraux",
    secondary_muscles: fixture.secondaryMuscles ?? ["Triceps"],
    target: "Pectoraux",
    media_id: fixture.id,
    image: `images/${fixture.id}.jpg`,
    gif_url: `videos/${fixture.id}.gif`,
    attribution: "Source de test",
    created_at: "2024-01-01T00:00:00.000Z",
  };
}

describe("Catalog import", () => {
  let app: FastifyInstance;
  let datasetDir: string;
  let mediaDir: string;

  beforeAll(async () => {
    app = await buildApp();
  });

  beforeEach(async () => {
    await app.db.collection<Record<string, unknown> & { _id: string }>("exercises").deleteMany({});
    await app.db.collection("catalog_meta").deleteMany({});

    datasetDir = await mkdtemp(join(tmpdir(), "vidar-dataset-"));
    mediaDir = await mkdtemp(join(tmpdir(), "vidar-media-"));
    await mkdir(join(datasetDir, "data"), { recursive: true });
    await mkdir(join(datasetDir, "images"), { recursive: true });
    await mkdir(join(datasetDir, "videos"), { recursive: true });

    await Bun.write(join(datasetDir, "images", "0001.jpg"), "image-0001");
    await Bun.write(join(datasetDir, "videos", "0001.gif"), "gif-0001");
    await writeDataset(datasetDir, [rawExercise({ id: "0001", name: "Développé couché" })]);
  });

  afterAll(async () => {
    await app.close();
  });

  it("normalizes, computes the tracking type and copies media", async () => {
    await writeDataset(datasetDir, [
      rawExercise({
        id: "0001",
        name: "Développé couché",
        equipment: "Bande élastique",
        secondaryMuscles: ["Trapèze", "Triceps", "Trapèze"],
      }),
    ]);

    const result = await runImport(app, datasetDir, mediaDir);

    expect(result.read).toBe(1);
    expect(result.inserted).toBe(1);
    expect(result.mediaCopied).toBe(2);

    const document = await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .findOne({ _id: "0001" });
    expect(document?.ownerId).toBeNull();
    expect(document?.equipment).toBe("élastique");
    expect(document?.equipmentRaw).toBe("Bande élastique");
    expect(document?.secondaryMuscles).toEqual(["trapèzes", "Triceps"]);
    expect(document?.trackingType).toBe("weight_reps");
    expect(document?.attribution).toBe("Source de test");

    expect(await Bun.file(join(mediaDir, "images", "0001.jpg")).text()).toBe("image-0001");
    expect(await Bun.file(join(mediaDir, "videos", "0001.gif")).text()).toBe("gif-0001");
  });

  it("computes duration tracking for cardio and bodyweight for bodyweight moves", async () => {
    await mkdir(join(datasetDir, "images"), { recursive: true });
    await mkdir(join(datasetDir, "videos"), { recursive: true });
    await Bun.write(join(datasetDir, "images", "0002.jpg"), "x");
    await Bun.write(join(datasetDir, "videos", "0002.gif"), "x");
    await Bun.write(join(datasetDir, "images", "0003.jpg"), "x");
    await Bun.write(join(datasetDir, "videos", "0003.gif"), "x");

    await writeDataset(datasetDir, [
      rawExercise({ id: "0002", name: "Course", type: "cardio" }),
      rawExercise({ id: "0003", name: "Pompes", equipment: "Poids du corps" }),
    ]);

    await runImport(app, datasetDir, mediaDir);

    const cardio = await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .findOne({ _id: "0002" });
    const bodyweight = await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .findOne({ _id: "0003" });
    expect(cardio?.trackingType).toBe("duration");
    expect(bodyweight?.trackingType).toBe("bodyweight_reps");
  });

  it("is idempotent: replay inserts nothing and copies no media", async () => {
    const first = await runImport(app, datasetDir, mediaDir);
    expect(first.inserted).toBe(1);

    const second = await runImport(app, datasetDir, mediaDir);

    expect(second.inserted).toBe(0);
    expect(second.updated).toBe(0);
    expect(second.unchanged).toBe(1);
    expect(second.mediaCopied).toBe(0);
    expect(second.mediaSkipped).toBe(2);
    expect(
      await app.db
        .collection<Record<string, unknown> & { _id: string }>("exercises")
        .countDocuments()
    ).toBe(1);
  });

  it("updates a document when the source content changes", async () => {
    await runImport(app, datasetDir, mediaDir);
    await writeDataset(datasetDir, [
      rawExercise({ id: "0001", name: "Développé couché haltères" }),
    ]);

    const result = await runImport(app, datasetDir, mediaDir);

    expect(result.updated).toBe(1);
    const document = await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .findOne({ _id: "0001" });
    expect(document?.name).toBe("Développé couché haltères");
  });

  it("never overwrites a locked document", async () => {
    await runImport(app, datasetDir, mediaDir);
    await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .updateOne({ _id: "0001" }, { $set: { locked: true, name: "Correction manuelle" } });
    await writeDataset(datasetDir, [rawExercise({ id: "0001", name: "Nom source" })]);

    const result = await runImport(app, datasetDir, mediaDir);

    expect(result.locked).toBe(1);
    const document = await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .findOne({ _id: "0001" });
    expect(document?.name).toBe("Correction manuelle");
  });

  it("applies corrections read from catalog.corrections.json", async () => {
    await Bun.write(
      join(datasetDir, "catalog.corrections.json"),
      JSON.stringify({
        "0001": { name: "Nom corrigé", trackingType: "reps", locked: true },
      })
    );

    await runImport(app, datasetDir, mediaDir);

    const document = await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .findOne({ _id: "0001" });
    expect(document?.name).toBe("Nom corrigé");
    expect(document?.trackingType).toBe("reps");
    expect(document?.locked).toBe(true);
  });

  it("flags known duplicates", async () => {
    await Bun.write(join(datasetDir, "images", "1371.jpg"), "x");
    await Bun.write(join(datasetDir, "videos", "1371.gif"), "x");
    await writeDataset(datasetDir, [
      rawExercise({ id: "0001", name: "Canonique" }),
      rawExercise({ id: "1371", name: "Doublon" }),
    ]);

    await runImport(app, datasetDir, mediaDir);

    const duplicate = await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .findOne({ _id: "1371" });
    expect(duplicate?.duplicateOf).toBe("0088");
  });

  it("reports missing media without failing the import", async () => {
    await writeDataset(datasetDir, [rawExercise({ id: "0009", name: "Sans média" })]);

    const result = await runImport(app, datasetDir, mediaDir);

    expect(result.inserted).toBe(1);
    expect(result.mediaMissing).toBe(2);
  });
});

async function runImport(app: FastifyInstance, datasetDir: string, mediaDir: string) {
  const { importCatalog } = await import("./catalog.importer");
  return importCatalog(app.db, { datasetDir, mediaDir });
}

async function writeDataset(
  datasetDir: string,
  exercises: ReturnType<typeof rawExercise>[]
): Promise<void> {
  await Bun.write(join(datasetDir, "data", "exercises.fr.json"), JSON.stringify(exercises));
}
