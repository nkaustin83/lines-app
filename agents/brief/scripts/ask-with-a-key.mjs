// Asks one of your signed Lines rules about an issue, with a key and no one at the keyboard. Tried on Node 24. Nothing to install.
//   LINES_ADDRESS, LINES_KEY: the address, and the key after "Bearer", from Settings, Integrations, Connect an application, A script or a server.
const { LINES_ADDRESS: address, LINES_KEY: key } = process.env;
const [rule, title, body = ""] = process.argv.slice(2);
if (!address || !key || !rule || !title) throw new Error('Set LINES_ADDRESS and LINES_KEY, then: node ask-with-a-key.mjs is-bug "The issue\'s title" "Its body"');

const response = await fetch(address, {
  method: "POST",
  headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "ask", arguments: { rule, title, body } } }),
});
if (response.status === 401) throw new Error("Lines refused the key. Look for it in Settings, Integrations, Applications.");
const text = await response.text();
const { result, error } = JSON.parse(text.split("\n").find((line) => line.startsWith("data: "))?.slice(6) ?? text);
if (error || result.isError) throw new Error(error?.message ?? error ?? result.content[0].text);
console.log(result.structuredContent);
