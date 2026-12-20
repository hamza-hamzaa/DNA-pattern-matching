# DNA pattern matcher (web app)

A browser interface for this project. Open `app/index.html` in any browser: no build step and no server needed.

- `engine.js`: the project's five algorithms and data structures, ported from the C++ in this repo (brute force, Rabin-Karp, Boyer-Moore-Horspool with the HashTable, Aho-Corasick with the Trie and Queue, and the suffix array).
- `app.js`: the interface. You paste or upload a DNA sequence, add patterns, compare match counts, positions and timings, and step through how each algorithm works.

The port was checked against the compiled C++ on 400 random tests. Every algorithm's per-pattern count, its match positions and the totals printed by `main.cpp` matched.
