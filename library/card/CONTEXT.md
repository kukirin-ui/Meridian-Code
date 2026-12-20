# Card rules

What a library card is (fix or lesson, size limits per field, ICM lines), which cards are the same, how two merge.

- Kind: rule · state: built · after: kernel/json · web after: front/chat-kit, kernel/text, learn-gate, pack, search, phone/termux-jobs

## The code

Taken from Core's LibCards.java (lines 31-152, 210-273), bodies unchanged. Core's tests for it are its tests.

## The rules in numbers

- same card: lang + one-line signature + SHA-256 of the fixed text without \r, trailing spaces or blank end lines
- id: F- (fix) or T- (lesson) + first 16 hex of SHA-256(key)
- merge: the old id and first time stay, the newer text wins, count + 1
