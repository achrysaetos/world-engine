"use client";

import { useEffect, useRef, useState } from "react";

import {
  createSession,
  restartSession,
  retryStarted,
  submitStarted,
  turnFailed,
  turnResolved,
} from "../lib/game-session.mjs";
import { referee } from "../lib/referee/index.mjs";

const MOCK_DELAY_MS = 520;

function pause(milliseconds) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

function StoryTurn({ turn }) {
  const isPlayer = turn.speaker === "player";
  const isCommand = isPlayer && turn.kind !== "action";

  return (
    <article
      className={`story-turn ${isPlayer ? "story-turn--player" : "story-turn--world"}`}
    >
      <p className="story-turn__eyebrow">{turn.eyebrow}</p>
      <div
        className={`story-turn__body ${isCommand ? "story-turn__body--command" : ""}`}
      >
        {turn.body.split("\n\n").map((paragraph, index) => (
          <p key={`${turn.id}-${index}`}>{paragraph}</p>
        ))}
      </div>
    </article>
  );
}

function PendingTurn() {
  return (
    <div className="pending-turn" role="status" aria-live="polite">
      <span className="pending-turn__dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>The world is moving…</span>
    </div>
  );
}

export function PlayScreen() {
  const [session, setSession] = useState(createSession);
  const [draft, setDraft] = useState("");
  const endRef = useRef(null);
  const composerRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({
      behavior: session.turns.length > 1 ? "smooth" : "auto",
      block: "end",
    });
  }, [session.pending, session.turns.length]);

  async function resolveEntry(entry, { retry = false } = {}) {
    if (session.pending) {
      return;
    }

    const turnNumber = session.turnNumber + 1;
    setSession((current) =>
      retry
        ? retryStarted(current)
        : submitStarted(current, entry),
    );

    if (!retry && entry.kind === "action") {
      setDraft("");
    }

    try {
      await pause(MOCK_DELAY_MS);
      const turn = await referee.resolveTurn({
        action: entry.body,
        kind: entry.kind,
        turnNumber,
      });
      setSession((current) => turnResolved(current, turn));
    } catch {
      setSession((current) =>
        turnFailed(
          current,
          "The local referee could not answer. Your action is safe to retry.",
        ),
      );
    }
  }

  function submitDraft(event) {
    event?.preventDefault();
    const action = draft.trim();
    if (!action || session.pending) {
      return;
    }

    void resolveEntry({
      kind: "action",
      body: action,
    });
  }

  function handleComposerKeyDown(event) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submitDraft();
    }
  }

  function handleRestart() {
    if (
      session.turns.length > 1 &&
      !window.confirm("Restart this story from the opening scene?")
    ) {
      return;
    }

    setSession(restartSession());
    setDraft("");
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }

  return (
    <main className="play-shell">
      <header className="play-header">
        <a className="brand" href="#story" aria-label="World Engine story">
          <span className="brand__mark" aria-hidden="true">
            W
          </span>
          <span>
            <strong>World Engine</strong>
            <small>The world answers back</small>
          </span>
        </a>

        <div className="play-header__actions">
          <span
            className="mode-badge"
            title="Deterministic local responses; no model is connected"
          >
            <span aria-hidden="true" />
            Local demo
          </span>
          <button
            className="restart-button"
            type="button"
            onClick={handleRestart}
            disabled={session.pending}
          >
            Restart
          </button>
        </div>
      </header>

      <section
        className="story-feed"
        id="story"
        aria-label="Story"
        aria-live="polite"
      >
        <div className="story-feed__intro">
          <p>Tonight’s story</p>
          <h1>The letter at Vesper Station</h1>
          <span>Contemporary mystery · One rainy night</span>
        </div>

        {session.turns.map((turn) => (
          <StoryTurn key={turn.id} turn={turn} />
        ))}

        {session.pending ? <PendingTurn /> : null}

        {session.error ? (
          <div className="error-banner" role="alert">
            <div>
              <strong>The story paused.</strong>
              <span>{session.error}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                session.retry &&
                void resolveEntry(session.retry, { retry: true })
              }
            >
              Retry
            </button>
          </div>
        ) : null}

        <div ref={endRef} className="story-feed__end" />
      </section>

      <footer className="composer-dock">
        <form className="composer" onSubmit={submitDraft}>
          <label className="sr-only" htmlFor="player-action">
            Write what you do or say
          </label>
          <textarea
            id="player-action"
            ref={composerRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleComposerKeyDown}
            placeholder="Write what you do or say…"
            rows={2}
            maxLength={800}
            disabled={session.pending}
            autoFocus
          />

          <div className="composer__bar">
            <div className="time-controls">
              <button
                type="button"
                onClick={() =>
                  void resolveEntry({ kind: "next", body: "NEXT" })
                }
                disabled={session.pending}
                title="Wait for the next meaningful moment"
              >
                NEXT
              </button>
              <button
                type="button"
                onClick={() =>
                  void resolveEntry({ kind: "skip", body: "SKIP" })
                }
                disabled={session.pending}
                title="Jump to the end of the current event"
              >
                SKIP
              </button>
            </div>

            <div className="composer__submit">
              <span>Enter to send · Shift+Enter for a new line</span>
              <button
                className="send-button"
                type="submit"
                disabled={session.pending || !draft.trim()}
                aria-label="Send action"
              >
                <span>Send</span>
                <span aria-hidden="true">↑</span>
              </button>
            </div>
          </div>
        </form>
        <p className="demo-note">
          Deterministic mock referee · No model connected
        </p>
      </footer>
    </main>
  );
}
