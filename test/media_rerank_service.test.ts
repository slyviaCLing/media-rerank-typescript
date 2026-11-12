import test from "node:test";
import assert from "node:assert/strict";
import { chooseDelivery } from "../src/media_rerank_service.ts";

test("creator delivery puts the matching concert clip first", () => {
  const assets = [
    { id: "clip-cooking", title: "Weeknight cooking", transcript: "A quick pasta recipe", deliveryUrl: "https://media.example/cooking" },
    { id: "clip-concert", title: "Live concert encore", transcript: "A live concert with an acoustic encore", deliveryUrl: "https://media.example/concert" },
    { id: "clip-interview", title: "Artist interview", transcript: "A creator talks about recording songs", deliveryUrl: "https://media.example/interview" }
  ];
  const result = chooseDelivery("live concert", assets, 3);
  assert.equal(result[0].id, "clip-concert");
  assert.equal(result[2].id, "clip-interview");
});
