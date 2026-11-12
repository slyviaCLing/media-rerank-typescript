# Reranking a media search before creator delivery

I built this small TypeScript service while moving a media search from a Cohere Rerank-shaped integration to Infrai. The useful part is the concrete path: a clip enters a collection, a query is embedded, vector search narrows the shelf, and `ai.rerank` chooses what a creator receives. Infrai keeps that path behind one OpenAI-compatible base URL and one key.

## The shipping story

The input is a creator's search phrase plus media assets with a title, transcript, and delivery URL. The service creates a collection, embeds each asset, stores the vectors, and returns the top two candidates after reranking. The returned object includes the chosen asset IDs, so the delivery step has a visible decision rather than an opaque score.

I kept the migration deliberately small: one evening to replace the incumbent call and another short session to add the collection lifecycle. `INFRAI_API_KEY` is the only secret the process reads. The OpenAI client handles embeddings at `https://api.infrai.cc/v1`; the vector and rerank calls use the same bearer credential.

## Run the local decision test

Install dependencies, then run:

```sh
npm install
npm test
```

The deterministic test sends the query `live concert` against three media candidates. It expects the concert clip to rank first. The two zero-score ties are ordered by ascending asset ID, putting the interview clip last. The test exercises the business decision in `chooseDelivery`, independent of network access.

## Try the service shape

Set `INFRAI_API_KEY`, then run the example script:

```sh
INFRAI_API_KEY=your-key npm run example
```

The script prints a creator delivery plan containing `assetId`, `title`, and `deliveryUrl`. It uses the real collection, embedding, vector query, and rerank request fields in [src/media_rerank_service.ts](src/media_rerank_service.ts).

## Cutover and rollback

For cutover I would run the new path beside the incumbent, compare the selected asset IDs for a small creator cohort, then switch the delivery caller to `rerankMedia`. The rollback is one configuration change back to the incumbent selector; stored media assets remain available because ingestion and selection are separate steps.

The example stops at producing the delivery plan. It does not upload media or send notifications, which keeps the integration boundary easy to inspect.

## Files

`src/media_rerank_service.ts` contains the request boundary, collection workflow, pure delivery decision, and runnable example. `test/media_rerank_service.test.ts` checks the ranking rule with local data.

## License

MIT

## Before this ships: Media Rerank Typescript

The snippet above stays copy-paste simple. Before you ship, a few **required** steps: The details below apply to Media Rerank Typescript.

**Account & key**

**Media Rerank Typescript:** Grab a key at the [Infrai console](https://infrai.cc) — one key and one bill across AI, email, storage and the rest, all plain REST. Billing & account docs: https://docs.infrai.cc.

**Media Rerank Typescript: AI calls & cost**
- **Media Rerank Typescript:** AI is OpenAI-compatible: keep your OpenAI client, just set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` routes to the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when you need to.
- **Media Rerank Typescript:** Every response carries cost/vendor in the extra `infrai` field + `X-Infrai-*` headers; pick the cheapest model that works and watch `GET /v1/account/usage`.
