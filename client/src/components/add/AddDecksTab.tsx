import { Link } from "react-router-dom";
import { useT } from "../../i18n";
import { useProfile } from "../../profile";

const DECKS = [
  { topic: "work", level: "B1", words: 30, hintKey: "add.deckWork" },
  { topic: "travel", level: "A2–B1", words: 25, hintKey: "add.deckTravel" },
  { topic: "everyday", level: "B2", words: 40, hintKey: "add.deckIt" },
  { topic: "feelings", level: "A2", words: 20, hintKey: "add.deckSmallTalk" },
];

export default function AddDecksTab() {
  const { t } = useT();
  const { current } = useProfile();

  let heroLevel = "B1";
  if (current !== null) {
    heroLevel = current.level;
  }

  return (
    <div className="add-tab-stack">
      <section className="card add-deck-hero">
        <div className="add-deck-hero__emoji" aria-hidden="true">🦉</div>
        <div>
          <h3>{t("add.deckHeroTitle")}</h3>
          <p className="muted small">{t("add.deckHeroHint", { level: heroLevel })}</p>
        </div>
        <Link className="button primary sm" to="/suggest">
          ✨ {t("add.deckHeroBtn")}
        </Link>
      </section>
      <div className="deck-grid">
        {DECKS.map((deck) => (
          <section key={deck.topic} className="card deck">
            <div className="deck__emoji" aria-hidden="true">📚</div>
            <h3>{t(`topic.${deck.topic}`)}</h3>
            <p className="muted small">{t(deck.hintKey)}</p>
            <div className="deck__tags">
              <span className="tag">{deck.level}</span>
              <span className="tag">{deck.words} {t("add.deckWords")}</span>
              <span className="tag brand">{deck.words * 3} {t("add.deckContexts")}</span>
            </div>
            <Link className="button sm ghost" to="/suggest">
              {t("add.deckAdd")}
            </Link>
          </section>
        ))}
      </div>
    </div>
  );
}
