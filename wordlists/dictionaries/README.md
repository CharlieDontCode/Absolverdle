# Normal-mode guess dictionaries

These files back **Normal Mode** (the default). They only widen the guesses that
are accepted; puzzle answers always come from the curated Absolverdle word
lists (`wordlists/Absolverdle_Word_List.xlsx` / `static/wordlists.js`).
**Hard Mode** ignores these files and accepts only curated Absolverdle words.

| File | Length | Words | Source |
| --- | --- | --- | --- |
| `wordle-allowed-5.txt` | 5 letters | 14,855 | Wordle allowed guesses from [`tabatkins/wordle-list`](https://github.com/tabatkins/wordle-list) (`words` file) |
| `normal-allowed-6.txt` | 6 letters | 29,874 | 6-letter English words filtered from [`dwyl/english-words`](https://github.com/dwyl/english-words) (`words_alpha.txt`) |

Wordle has no official 6-letter mode, so the 6-letter Normal-mode dictionary is
a standard English word list. Curated Absolverdle words (and any custom words
added in the Demo Lab) are always accepted in both modes.

Regenerate `static/guess-dictionary.js` after editing these files:

```powershell
python tools/build_guess_dictionary.py
# or re-download the upstream lists first:
python tools/build_guess_dictionary.py --refresh
```
