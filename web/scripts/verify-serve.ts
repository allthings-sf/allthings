import * as Alchemy from "alchemy";
import * as Cloudflare from "alchemy/Cloudflare";
import * as Core from "alchemy/Test/Core";
import { seededDatabase } from "allthings-core/tests/support/database.ts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Scope from "effect/Scope";
import { compatibility } from "../src/compatibility.ts";
import { serve } from "../tests/support/socket.ts";
import { hyperdriveTo } from "../tests/support/stack.ts";

/**
 * The site on this machine for CodeRabbit Verify (scripts/verify/ at the
 * repository root): the Worker as infra/src/web.ts deploys it, run in
 * workerd by Alchemy's local runtime as the tests run it
 * (tests/support/stack.ts), reading core's seeded test database over a
 * local Postgres socket. Its state is in memory and nothing reaches
 * Cloudflare. `ORIGIN` is allthings.dev, as on every stage, so canonical
 * URLs name it and robots.txt keeps crawlers out, as on a preview.
 *
 *   bun run build && bun scripts/verify-serve.ts   # http://127.0.0.1:8787
 *   PORT=4000 bun scripts/verify-serve.ts
 */

const port = Number(process.env["PORT"] ?? 8787);
const database = await serve(await seededDatabase());

const Stack = Alchemy.Stack(
  "allthings-verify",
  { providers: Cloudflare.providers(), state: Alchemy.inMemoryState() },
  Effect.gen(function* () {
    const { url } = yield* Cloudflare.Worker("Web", {
      main: new URL("../src/worker.ts", import.meta.url).pathname,
      compatibility,
      assets: new URL("../dist/public", import.meta.url).pathname,
      env: {
        ORIGIN: "https://allthings.dev",
        HYPERDRIVE: yield* Cloudflare.Hyperdrive.Connection("WebHyperdrive", {
          origin: hyperdriveTo(database.url),
        }),
      },
      dev: { host: "127.0.0.1", port, strictPort: true },
    });
    return { url };
  }),
);

const options = { providers: Cloudflare.providers(), dev: true };
const scope = Scope.makeUnsafe("sequential");
const sidecar = Core.makeSidecarHandle(options);

const release = async (step: () => Promise<unknown>): Promise<boolean> => {
  try {
    await step();
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
};

let stopping: Promise<never> | undefined;

/**
 * Releases the Worker, the local runtime and the database, each even when
 * one before it fails, once however many signals arrive, then exits: with
 * `code`, or 1 if a release failed.
 */
const stop = (code: number): Promise<never> =>
  (stopping ??= (async () => {
    const released = [
      await release(() => Effect.runPromise(Scope.close(scope, Exit.void))),
      await release(async () => {
        if (sidecar !== undefined) await Effect.runPromise(sidecar.close);
      }),
      await release(() => database.stop()),
    ];
    process.exit(released.every(Boolean) ? code : 1);
  })());
process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

try {
  const { url } = await Core.run(
    Core.makeDeploy(options, scope)(Stack),
    options,
    scope,
    sidecar,
  );
  console.log(`allthings: serving ${url}`);
} catch (error) {
  console.error(error);
  await stop(1);
}
