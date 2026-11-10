import { t } from "../i18n";
import { MarkIcon } from "./icons";

/**
 * The atlas opening: a top bar and the mark, centred. index.html draws the same thing before
 * any script runs (its `.boot` styles are inline there), so the page looks the same from the
 * first byte until the codex is read. If the codex can't be read, a calm line and Try again.
 */
export function Boot({ retry }: { retry?: () => void }) {
  return (
    <div className="boot">
      <header className="boot-top">
        <MarkIcon />
        <span>{t("app.name")}</span>
      </header>
      <div className="boot-stage">
        <span className={`boot-mark${retry ? " still" : ""}`}>
          <MarkIcon size={48} />
        </span>
        {retry ? (
          <>
            <p className="boot-note" role="alert">
              {t("app.error")}
            </p>
            <button className="retry" data-action="retry" onClick={retry}>
              {t("app.retry")}
            </button>
          </>
        ) : (
          <p className="sr" role="status">
            {t("app.loading")}
          </p>
        )}
      </div>
    </div>
  );
}
