import { MAX_QUERY_ROWS } from "./nodeRowLimits";

type Row = Record<string, unknown>;

const executionTimeoutMs = 5_000;
const maxOutputChars = 10_000_000;

// Only these static bootstraps become script text. Code and rows cross as data.
const workerScript = `
  self.onmessage = ({ data: { code, input }, ports: [reply] }) => {
    self.onmessage = null;
    const send = reply.postMessage.bind(reply);
    const stringify = JSON.stringify;
    const isArray = Array.isArray;
    try {
      const rows = new Function("input", code)(input);
      if (!isArray(rows)) throw new Error("JavaScript nodes must return an array of objects.");
      if (rows.length > ${MAX_QUERY_ROWS}) throw new Error("JavaScript nodes can return up to ${MAX_QUERY_ROWS} rows.");
      // Send the same JSON data that the table import will accept.
      const json = stringify(rows);
      if (json.length > ${maxOutputChars}) throw new Error("JavaScript output is too large.");
      send({ type: "result", json });
    } catch (error) {
      send({ type: "error", message: String(error).slice(0, 1000) });
    }
  };
`;

const frameDocument = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<script>
  addEventListener("message", function start(event) {
    if (event.source !== parent || event.data?.type !== "run" || event.ports.length !== 1) return;
    removeEventListener("message", start);
    const [reply] = event.ports;
    const channel = new MessageChannel();
    let worker;
    let timer;
    const url = URL.createObjectURL(new Blob([${JSON.stringify(workerScript)}], { type: "text/javascript" }));

    function finish(result) {
      clearTimeout(timer);
      worker?.terminate();
      channel.port1.close();
      channel.port2.close();
      reply.postMessage(result);
      reply.close();
    }

    try {
      worker = new Worker(url);
      worker.onerror = () => finish({ type: "error", message: "Could not run JavaScript in the sandbox." });
      channel.port1.onmessage = ({ data }) => finish(data);
      channel.port1.onmessageerror = () => finish({ type: "error", message: "Could not read the JavaScript output." });
      timer = setTimeout(() => finish({ type: "error", message: "JavaScript execution timed out." }), ${executionTimeoutMs});
      worker.postMessage({ code: event.data.code, input: event.data.input }, [channel.port2]);
    } catch (error) {
      finish({ type: "error", message: String(error) });
    } finally {
      URL.revokeObjectURL(url);
    }
  });
</script>`;

export function runJavaScriptInSandbox(code: string, input: Row[]): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    const channel = new MessageChannel();
    const cleanup = () => {
      window.clearTimeout(timer);
      channel.port1.close();
      channel.port2.close();
      frame.remove();
    };
    const fail = (message: string) => {
      cleanup();
      reject(new Error(message));
    };

    const timer = window.setTimeout(
      () => fail("JavaScript sandbox timed out."),
      executionTimeoutMs + 2_000,
    );

    channel.port1.onmessage = ({ data }) => {
      try {
        if (data?.type === "error" && typeof data.message === "string") {
          throw new Error(data.message);
        }
        if (data?.type !== "result" || typeof data.json !== "string" || data.json.length > maxOutputChars) {
          throw new Error("Invalid JavaScript sandbox response.");
        }
        const rows: unknown = JSON.parse(data.json);
        if (!Array.isArray(rows) || rows.length > MAX_QUERY_ROWS) {
          throw new Error("JavaScript nodes must return an array of objects.");
        }
        for (const [index, row] of rows.entries()) {
          if (!row || typeof row !== "object" || Array.isArray(row)) {
            throw new Error(`JavaScript row ${index + 1} is not an object.`);
          }
        }
        cleanup();
        resolve(rows);
      } catch (error) {
        fail(String(error instanceof Error ? error.message : error));
      }
    };
    channel.port1.onmessageerror = () => fail("Could not read the JavaScript sandbox response.");

    frame.hidden = true;
    frame.title = "JavaScript sandbox";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.srcdoc = frameDocument;
    frame.addEventListener("load", () => {
      try {
        // Opaque origins require "*". The private port authenticates the reply.
        if (!frame.contentWindow) throw new Error();
        frame.contentWindow.postMessage({ type: "run", code, input }, "*", [channel.port2]);
      } catch {
        fail("Could not send input to the JavaScript sandbox.");
      }
    }, { once: true });
    document.body.append(frame);
  });
}
