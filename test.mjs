import { test } from "node:test";
import assert from "node:assert/strict";
import { convertText } from "./main.ts";

test("nested API objects, optional fields, booleans and null", () => {
  assert.equal(convertText('[{"id":1,"customer":{"name":"Ada","city":"Lagos"}},{"id":2,"customer":{"name":"Bola"},"active":false,"status":null}]'),
    'active,customer.city,customer.name,id,status\n,Lagos,Ada,1,\nfalse,,Bola,2,\n');
});

test("large IDs remain exact, including adjacent distinct integers", () => {
  assert.equal(convertText('[{"id":9007199254740992},{"id":9007199254740993},{"id":9223372036854775807}]'),
    'id\n9007199254740992\n9007199254740993\n9223372036854775807\n');
});

test("literal dotted and nested fields remain separate across rows", () => {
  assert.equal(convertText('[{"user.id":"literal","user":{"id":"nested"}},{"user":{"id":"next"}},{"user.id":"direct"}]'),
    'user.id,user\\.id\nnested,literal\nnext,\n,direct\n');
});

test("escaping dots and backslashes is injective for distinct paths", () => {
  const input = JSON.stringify([{ "a.b": 1, a: { b: 2 }, "a\\.b": 3, "a\\": { b: 4 }, "a\\b": 5 }]);
  const result = convertText(input).trimEnd().split("\n");
  const headers = result[0].split(",");
  assert.equal(headers.length, 5);
  assert.equal(new Set(headers).size, 5);
  assert.deepEqual(Object.fromEntries(headers.map((h, i) => [h, result[1].split(",")[i]])),
    {"a.b":"2","a\\.b":"1","a\\\\.b":"4","a\\\\\\.b":"3","a\\\\b":"5"});
});

test("numeric tokens inside arrays and nested objects are exact", () => {
  assert.equal(convertText('[{"items":[9007199254740993,{"id":9223372036854775807}]}]'),
    'items\n"[9007199254740993,{""id"":9223372036854775807}]"\n');
});

test("precision-sensitive decimals, exponents, and negative zero", () => {
  assert.equal(convertText('[{"n":0.123456789012345678901},{"n":1e400},{"n":-0}]'),
    'n\n0.123456789012345678901\n1e400\n-0\n');
});

test("commas, newlines, quotes and Unicode survive CSV quoting", () => {
  assert.equal(convertText(JSON.stringify([{name:'Ada, "A"\nB',city:"Ibadan",note:"你好"}])),
    'city,name,note\nIbadan,"Ada, ""A""\nB",你好\n');
});

test("empty containers and schema changes remain distinct", () => {
  assert.equal(convertText('[{"a":{},"b":[]},{"a":{"x":1},"b":true}]'),
    'a,a.x,b\n{},,[]\n,1,true\n');
});

test("prototype-like names are ordinary data fields", () => {
  assert.equal(convertText('[{"__proto__":{"x":9},"constructor":2,"toString":3}]'),
    '__proto__.x,constructor,toString\n9,2,3\n');
});

test("reject invalid root, primitive rows, malformed JSON and empty keys", () => {
  for (const input of ['{}','[1]','[null]','[','[{"":1}]']) assert.throws(() => convertText(input));
});

test("empty data is represented explicitly as an empty CSV", () => {
  assert.equal(convertText('[]'), '');
});

test("wide sparse rows do not shift columns or leak old values", () => {
  const first = Object.fromEntries(Array.from({length: 100}, (_,i) => ["k"+String(i).padStart(3,"0"), i]));
  const output = convertText(JSON.stringify([first,{k099:7},{k000:8}])).trimEnd().split("\n");
  assert.equal(output[0].split(",").length, 100);
  assert.equal(output[2].split(",").length, 100);
  assert.equal(output[2].split(",")[99], "7");
  assert.equal(output[2].split(",")[0], "");
  assert.equal(output[3].split(",")[0], "8");
  assert.equal(output[3].split(",")[99], "");
});
