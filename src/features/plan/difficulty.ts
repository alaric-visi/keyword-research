// Fetching the ranking difficulty that feeds the priority score. DataForSEO charges for it, so it always asks first.

import { isCancelled } from "../../core/http";
import { plural } from "../../core/keywords";
import type { Row } from "../../core/research-list";
import { sum } from "../../core/sum";
import { explainDataForSeoError, getDifficulty, MAX_KEYWORDS, MAX_LENGTH, priceOf } from "../../sources/dataforseo";
import { fmtInt, fmtMoney } from "../../ui/format";
import { setFailure, setStatus, whileBusy } from "../../ui/status";
import { requireDataForSeoLogin } from "../keys/panel";
import { rows, saveRows } from "../projects/lists";

/** Difficulty changes slowly, so figures are kept for about six months before they're offered again. */
const FRESH_MS = 182 * 86_400_000;

export const needsDifficulty = ({ keyword, difficulty }: Row) => keyword.length <= MAX_LENGTH && (!difficulty || Date.now() - Date.parse(difficulty.checkedAt) > FRESH_MS);

/** Each request covers one country. */
function intoBatches(wanted: Row[]): Row[][] {
  const byCountry = new Map<string, Row[]>();
  for (const row of wanted) byCountry.set(row.country, [...(byCountry.get(row.country) ?? []), row]);
  return [...byCountry.values()].flatMap((list) => Array.from({ length: Math.ceil(list.length / MAX_KEYWORDS) }, (_, i) => list.slice(i * MAX_KEYWORDS, (i + 1) * MAX_KEYWORDS)));
}

const dollars = (amount: number) => (amount < 0.01 ? "under $0.01" : fmtMoney.format(amount));
const count = (n: number) => plural(n, "keyword", undefined, fmtInt.format(n));

export async function checkDifficulty(wanted: Row[]): Promise<void> {
  const login = requireDataForSeoLogin();
  if (!login || !wanted.length) return;
  const batches = intoBatches(wanted);
  const price = dollars(priceOf(wanted.length, batches.length));
  if (!confirm(`Check the ranking difficulty of ${count(wanted.length)}? DataForSEO will charge your account about ${price}. The keywords are sent to DataForSEO.`)) return setStatus("Nothing was checked, and nothing was charged.");

  let done = 0;
  let without = 0;
  const costs: (number | null)[] = [];
  const about = () => {
    const known = costs.filter((c) => c !== null);
    const charged = known.length === costs.length ? ` DataForSEO charged ${dollars(sum(known, (c) => c))}.` : "";
    return `Checked the difficulty of ${count(done)}.${charged}${without ? ` It has no figure for ${fmtInt.format(without)} of them.` : ""}`;
  };
  try {
    await whileBusy(async (signal) => {
      for (const batch of batches) {
        setStatus(`Checking difficulty… ${fmtInt.format(done)} of ${fmtInt.format(wanted.length)}`);
        const { scores, cost } = await getDifficulty(batch.map((r) => r.keyword), batch[0].country, login, signal);
        const checkedAt = new Date().toISOString();
        for (const { id, keyword } of batch) {
          const score = scores.get(keyword.toLowerCase()) ?? null;
          const row = rows.get(id); // It may have been removed in another tab.
          if (row) row.difficulty = { score, checkedAt };
          if (score === null) without++;
        }
        done += batch.length;
        costs.push(cost);
        saveRows(); // After each request, because it has been paid for.
      }
    });
    setStatus(about(), "ok");
  } catch (err) {
    const before = done ? ` ${about()}` : "";
    if (isCancelled(err)) setStatus(`Cancelled. DataForSEO may still charge for the request that was running.${before}`);
    else setFailure(err, (e) => `${explainDataForSeoError(e)}${before}`);
  }
}
