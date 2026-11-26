# Haskell → TypeScript

The standalone backend currently runs the Approach of Azathoth preview. The original Haskell runtime remains necessary for complete games. No module is currently marked behaviorally verified.

## Inventory

- [Manifest](../migration/manifest.json) records source paths, declared module names, source import names, migration status, runtime wiring, tests and equivalence status. The identity is the source path because module names also repeat across entry points and packages.
- [Module map](../migration/module-map.json) is the manually maintained evidence and status overlay. An unmapped source defaults to pending.
- [Progress](../migration/progress.json) aggregates counts, including application code, build tools, entry points and reference test sources.
- [Workflow blockers](../migration/blocked.json) tracks unavailable Haskell reference execution separately from module progress.

The local Git repository was initialized with an empty branch. The first local commit records the migration files and touched third-edition frontend files. The surrounding Haskell sources and existing project history are outside that commit.

Apply changes to the mapping with `node migration/scan.mjs`. This reuses the indexed Haskell paths and imports. Use `node migration/scan.mjs --rescan` after changes to the Haskell sources or directory layout. Use `node migration/scan.mjs --check` to validate the generated artifacts. The inventory uses lexical imports for dependency discovery, including external package imports. It does not resolve linker ownership, CPP branches or implicit dependencies.

## Runtime batches

1. Inventoried the Haskell tree and recorded the existing preview as partial coverage. The TypeScript scenario catalog projection is integrated and has local tests. Reference execution has not verified its output.
2. Ported AH3e's reseeded 64-bit bounded dice draws and selection shuffle. The preview uses them for encounter deck setup and encounter tests, and undo carries the consumed random stream forward. The seed stays an exact decimal string in SQLite JSON. The package versions come from the project's [Stack snapshot](https://raw.githubusercontent.com/commercialhaskell/stackage-snapshots/master/nightly/2026/8/9.yaml). Local tests use published reference vectors from [random](https://github.com/haskell/random/blob/master/src/System/Random/Internal.hs) and [SplitMix](https://github.com/haskellari/splitmix/blob/master/src/System/Random/SplitMix.hs). Full scenario random traces still require matching the Haskell initialization order.
3. Connected a serialized message queue to table answers. It prepends choice messages, preserves the pending queue across questions, stops at terminal states, and bounds the number of messages per run. Starting item, investigator placement and entering the first action phase now run through that queue. Full dispatch and debug restoration remain pending.
4. Ported oriented deck draws and shuffling an event into the top two cards. The encounter path uses the shared top-draw utility.
5. Wired all 24 Approach of Azathoth event cards' printed neighborhoods and doom spaces into the setup queue. The first three top draws reveal the card, spawn a clue, shuffle the card into the top two neighborhood cards and pause for confirmation. The bottom draw supplies the first unstable location and adds the initial event doom after the printed setup doom. Tests cover persistence across all three confirmation pauses. Event encounter effects and complete setup deck allocation remain pending, so a seeded trace still cannot establish equivalence with the full Haskell setup.
6. Ported the neighborhood-clue and optional remnant trade encounter branches on events 9, 10, 14 and 17. If the investigator gains a neighborhood clue, the event goes to the public event discard and updates the unstable space. Otherwise it is shuffled into the top two again. Other branches of those cards remain pending.
7. Added serializable encounter choices and costs, test branch continuations, focus and clue rerolls, and the Ace of Swords reaction. The TypeScript tests cover compound resolution and serialization during a reroll.
8. Built the Core Set monster deck from the scenario's printed counts. Setup uses the game seed to choose two distinct Robed Figures from the pool, puts them in their printed locations, and shuffles the remaining nine cards. Monster draw and spawn rules remain pending. The TypeScript integration test confirms that the deck and its on-board cards use distinct IDs and that the fixed-seed setup is repeatable.
9. Allocated Core Set item, ally, spell and headline cards in ascending card-code order within the migrated registry. Setup shuffles their piles in the original relative order, keeps thirteen headlines and deals five items into the display. The scenario also allocates twelve Temporal Fissure cards and shuffles them from set-aside into the anomaly deck after the codex is installed. Deck membership, deterministic ordering and save round-trips are tested. Acquisition and card effects remain separate migration work.
10. Connected printed Common and Curio purchase offers to the card display. The encounter flow supports price rounding, trait and affordability checks, ownership transfer, display replenishment, the two replacements after declining a purchase, and conditional benefits after buying. Tests cover offers and continuation across JSON restore. General acquisition hooks, discounts and ongoing item effects remain partial.

## Next dependency chain

Complete scenario deck assembly and setup ordering from `AH3e.Engine.Setup` and `AH3e.Engine.Run`. Port the effect branches needed when the setup event cards are drawn as encounters. Keep the preview status for content with unresolved branches and validate the seeded setup trace against Haskell before treating it as equivalent.
