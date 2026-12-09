# Asks Core

A page may show and ask. It does not decide a rule a station already decides. The ask is `MeridianData.call`. One bridge, `engine.` (`EngineApi` in `engine/router`, `Ask` calls the station that owns the rule). If Core does not answer, the page does not fall back to a copy of the formula.

| Page | What it does |
|---|---|
| `library/pack/web/meridian-knowledge.js` | asks Core: `engine.pack`. Search, the cards a model is given, fusion of vector hits the page measured, the agent layer, the prefix, the size, whether a message is a task, a card's compact text and label, and which helper a question belongs to. The library view, the card text and the vector sidecar stay here. |
| `engine/speed-predictor/web/speed-predict.js` | asks Core: `engine.speed`. The page sends this phone's measurements and the model's size. It does not compute bytes per token or a speed. |
| `engine/fit/web/chat-engine-fit.js` | asks Core: `engine.fit`, `engine.tokens`, `engine.memory`. The page sends the messages, the context and the settings already chosen (cache type, mmap, mlock, speculative decoding, draft). `meshNeed` stays: Core does not decide it. The fit screen stays. |
| `engine/router/web/meridian-router.js` | stays: display only. It routes skill cards, recipes and proven fixes by the ICM card index. Java `Router` picks a model port by the table, health and load. Those are not the same rule. |
| `library/learn-gate/web/meridian-learn.js` | stays: display only. `check` filters a LEARN_CARD block in a chat reply (a short title, the template, a secret, a copy of a card just given). Java `LearnGate` is Core's last word on a NullCloud promotion, with different thresholds. Replacing one with the other would change the page's answers. `LearnedCards` stores cards; it does not make this decision. |
| `care/pulse/web/meridian-pulse.js` | stays: display only. It reads Core's rows and shows knowledge growth, the radar, the phone and advice. It does not judge a station's beat. Java `Pulse.judge` does that. Core can still answer `engine.pulse`. |

Left as they were, because they already only ask Core: `meridian-library.js` (`lib.*`), `meridian-mind.js`, `meridian-report.js`.
