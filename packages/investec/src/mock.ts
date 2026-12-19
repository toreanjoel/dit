// The mock CardApi: a real runtime client with no network. The server runs on
// this later (task 8). The card below is obviously fake.
import { runInNewContext } from "node:vm";
import type { CardApi, DitCard, Purchase } from "./types.js";

/** The state one mock client keeps: saved programs and what is published. */
interface MockState {
  /** Saved programs by id, in save order. */
  saved: Map<string, string>;
  /** The code text of the published program, if anything is. */
  published: string | null;
  /** The next code id, so ids are stable within one client. */
  nextId: number;
}

/** The one fake card the mock lists. Obviously fake; nothing real lives here. */
const MOCK_CARDS: readonly DitCard[] = [
  {
    cardKey: "mock-card-key-0000-0000-0001",
    maskedNumber: "\u2022\u2022\u2022\u2022 0000",
    isProgrammable: true,
    status: "Active",
  },
];

/**
 * Build a mock CardApi: a real runtime client with no network (SPEC section 15,
 * task 6). The server runs on this in task 8.
 *
 * saveCode stores the program and returns an id; publishCode makes it live;
 * getPublishedCode reads it back; simulate runs the program in a local sandbox
 * the way the card would, so mock mode tests the whole flow offline.
 *
 * @returns A CardApi with the same shape as the live one, so the rest of Dit
 *          cannot tell which it is holding.
 */
export function createMockApi(): CardApi {
  const state: MockState = { saved: new Map(), published: null, nextId: 1 };
  return {
    /**
     * List the mock cards. A fresh copy each call, so callers cannot mutate
     * the shared fixture.
     *
     * @returns One fake programmable card.
     */
    async listCards(): Promise<readonly DitCard[]> {
      return MOCK_CARDS.map((card) => ({ ...card }));
    },
    /**
     * Save a program without publishing it.
     *
     * @param code The card program to save.
     * @returns The id of the saved program.
     */
    async saveCode(code: string): Promise<string> {
      const codeId = `mock-code-${state.nextId}`;
      state.nextId += 1;
      state.saved.set(codeId, code);
      return codeId;
    },
    /**
     * Publish a saved program so the mock card runs it.
     *
     * @param codeId The id returned by saveCode.
     * @throws Error when the id was never saved by this client.
     */
    async publishCode(codeId: string): Promise<void> {
      const code = state.saved.get(codeId);
      if (code === undefined) {
        throw new Error(`unknown code id "${codeId}"`);
      }
      state.published = code;
    },
    /**
     * Read back the program the mock card is running.
     *
     * @returns The published program as one string, or empty when nothing
     *          is published yet.
     */
    async getPublishedCode(): Promise<readonly string[]> {
      return state.published === null ? [] : [state.published];
    },
    /**
     * Run a purchase against a program in a local sandbox, with the decision
     * the card would make.
     *
     * @param code The program to test.
     * @param purchase The purchase to simulate.
     * @returns One execution shaped like the simulator's, with the decision
     *          in authorizationApproved.
     */
    async simulate(code: string, purchase: Purchase): Promise<readonly Record<string, unknown>[]> {
      const now = purchase.at === undefined ? Date.now() : Date.parse(purchase.at);
      const authorization = {
        centsAmount: String(purchase.amountCents),
        merchant: { category: { code: purchase.merchantCategoryCode } },
      };
      let decision: unknown = null;
      let logs: Array<{ level: string; content: string }> = [];
      try {
        // The same try/catch the card program itself uses: any surprise declines.
        const script = `${code}\ntry { decide(__authorization, __now); } catch (error) { false; }`;
        decision = runInNewContext(script, { __authorization: authorization, __now: now });
      } catch (error) {
        logs = [{ level: "error", content: String(error) }];
      }
      return [
        {
          type: "before_transaction",
          authorizationApproved: typeof decision === "boolean" ? decision : null,
          logs,
        },
      ];
    },
  };
}

