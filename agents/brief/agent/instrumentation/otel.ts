import { otel } from "eve/instrumentation/otel";

// No trace keeps an issue's words, a prompt, a tool's input or answer, or a reply: times, tokens, and outcomes only.
// eve's own default keeps content when the channel is public, and on this machine. eve's docs, observability/otel:
// "otel({ tracePolicy }) sets the most content any OTel destination can receive", and a policy that leaves out either
// side also deletes a run's stored payloads when it ends.
export default otel({
  tracePolicy: () => ({ emit: true, recordInputs: false, recordOutputs: false }),
});
