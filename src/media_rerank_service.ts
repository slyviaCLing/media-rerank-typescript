import OpenAI from "openai";
import { randomUUID } from "node:crypto";
import { z } from "zod";

export type MediaAsset = {
  id: string;
  title: string;
  transcript: string;
  deliveryUrl: string;
};

const mediaAssetBody = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  transcript: z.string().min(1),
  deliveryUrl: z.string().url()
});

const rerankBody = z.object({
  query: z.string().min(1),
  assets: z.array(mediaAssetBody).min(1)
});

type RankedAsset = MediaAsset & { relevance: number };

type Envelope<T> = {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
  metadata?: Record<string, unknown>;
};

const apiBase = "https://api.infrai.cc";

function key(): string {
  const value = process.env.INFRAI_API_KEY;
  if (!value) throw new Error("INFRAI_API_KEY is required");
  return value;
}

async function request<T>(path: string, body: Record<string, unknown>, method = "POST"): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const envelope = await response.json() as Envelope<T>;
    if (!envelope.ok) {
      if (response.status === 429 && attempt < 2) {
        const retryAfter = Number(response.headers.get("retry-after") ?? "1");
        await new Promise((resolve) => setTimeout(resolve, Math.max(1, retryAfter) * 1000 * (attempt + 1)));
        continue;
      }
      throw new Error(envelope.error?.message ?? envelope.error?.code ?? "Infrai request rejected");
    }
    if (envelope.data === undefined) throw new Error("Infrai response did not include data");
    return envelope.data;
  }
  throw new Error("Infrai request retry budget exhausted");
}

export function chooseDelivery(query: string, assets: MediaAsset[], limit = 2): RankedAsset[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return assets.map((asset) => {
    const text = `${asset.title} ${asset.transcript}`.toLowerCase();
    const relevance = terms.reduce((score, term) => score + (text.includes(term) ? 1 : 0), 0);
    return { ...asset, relevance };
  }).sort((a, b) => b.relevance - a.relevance || a.id.localeCompare(b.id)).slice(0, limit);
}

async function embed(client: OpenAI, input: string): Promise<number[]> {
  const result = await client.embeddings.create({ model: "text-embedding-3-small", input });
  return result.data[0].embedding;
}

export async function rerankMedia(query: string, assets: MediaAsset[]): Promise<RankedAsset[]> {
  const body = rerankBody.parse({ query, assets });
  query = body.query;
  assets = body.assets as MediaAsset[];
  const client = new OpenAI({ apiKey: key(), baseURL: "https://api.infrai.cc/v1" });
  const collection = `media-rerank-${randomUUID()}`;
  await request("/v1/vector/collection/create", { collection, dimension: 1536, metric: "cosine", metadata: { purpose: "media search" } });
  const vectors = [];
  for (const asset of assets) vectors.push({ id: asset.id, vector: await embed(client, `${asset.title}\n${asset.transcript}`), metadata: asset });
  await request("/v1/vector/upsert", { collection, vectors });
  const queryEmbedding = await embed(client, query);
  const found = await request<{ matches?: Array<{ id: string }> }>("/v1/vector/query", { collection, embedding: queryEmbedding, top_k: assets.length, filter: {}, include_metadata: true });
  const ids = (found.matches ?? []).map((item) => item.id);
  const candidates = ids.map((id) => assets.find((asset) => asset.id === id)).filter((asset): asset is MediaAsset => Boolean(asset));
  const ranked = await request<{ results?: Array<{ index: number; relevance_score: number }> }>("/v1/ai/rerank", { query, candidates: candidates.map((asset) => `${asset.title}: ${asset.transcript}`), top_k: 2, model: "auto", vendor: "cohere" });
  return (ranked.results ?? []).map((item) => ({ ...candidates[item.index], relevance: item.relevance_score }));
}

const demoAssets: MediaAsset[] = [
  { id: "clip-concert", title: "Live concert encore", transcript: "A live concert with an acoustic encore", deliveryUrl: "https://media.example/clip-concert" },
  { id: "clip-interview", title: "Artist interview", transcript: "A creator talks about recording new songs", deliveryUrl: "https://media.example/clip-interview" },
  { id: "clip-cooking", title: "Weeknight cooking", transcript: "A quick pasta recipe for home cooks", deliveryUrl: "https://media.example/clip-cooking" }
];

if (import.meta.url === `file://${process.argv[1]}`) {
  const selected = await rerankMedia("live concert", demoAssets);
  console.log(JSON.stringify({ query: "live concert", delivery: selected.map(({ id, title, deliveryUrl }) => ({ id, title, deliveryUrl })) }, null, 2));
}
