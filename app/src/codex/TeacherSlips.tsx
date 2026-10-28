import { useState } from "react";
import type { CodexIndex } from "../content/schema";
import { t } from "../i18n";
import { formatLocale } from "../i18n";
import { decodeSlip, type Slip } from "../state/slip";
import { entryNumber } from "./Contents";

/**
 * ?teacher=1: read the completion slips students show at the end of a tour. Codes are
 * decoded on this page only; nothing is stored or sent. A line may start with a name
 * ("Ana: ABCDE-FGHJK-…") so the table says whose slip it is.
 */
export function TeacherSlips({ index }: { index: CodexIndex }) {
  const [text, setText] = useState("");
  const titles = new Map(index.entries.map((e) => [e.number, e.title]));
  const date = new Intl.DateTimeFormat(formatLocale(), { dateStyle: "medium", timeZone: "UTC" });
  const rows = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(.*?)[:\t]\s*([0-9A-Za-z-\s]{20,})$/);
      const name = m ? m[1].trim() : "";
      const slip: Slip | null = decodeSlip(m ? m[2] : line);
      return { line, name, slip };
    });
  const ratio = (a: number, b: number) => t("teacher.ratio", { a, b });
  return (
    <main className="teacher">
      <h1>{t("teacher.title")}</h1>
      <p>{t("teacher.intro")}</p>
      <label className="teacher-paste">
        <span>{t("teacher.paste")}</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} spellCheck={false} />
      </label>
      {rows.length > 0 && (
        <table>
          <caption>{t("teacher.count", { n: rows.filter((r) => r.slip).length })}</caption>
          <thead>
            <tr>
              <th>{t("teacher.name")}</th>
              <th>{t("teacher.entry")}</th>
              <th>{t("teacher.stops")}</th>
              <th>{t("teacher.answers")}</th>
              <th>{t("teacher.parts")}</th>
              <th>{t("teacher.date")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ line, name, slip }, i) =>
              slip ? (
                <tr key={i}>
                  <td>{name}</td>
                  <td>
                    {entryNumber(slip.entry)} {titles.get(slip.entry) ?? ""}
                  </td>
                  <td>{ratio(slip.visited, slip.stops)}</td>
                  <td>{slip.questions ? ratio(slip.right, slip.questions) : "—"}</td>
                  <td>{ratio(slip.found, slip.parts)}</td>
                  <td>{date.format(new Date(slip.day * 86_400_000))}</td>
                </tr>
              ) : (
                <tr key={i} className="invalid">
                  <td>{name}</td>
                  <td colSpan={5}>
                    {t("teacher.invalid")} <code translate="no">{line}</code>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}
    </main>
  );
}
