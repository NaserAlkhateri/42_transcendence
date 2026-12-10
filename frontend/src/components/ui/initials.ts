const ARABIC_LETTER = /[؀-ۿݐ-ݿࢠ-ࣿ]/

/** Up to two initials: the first letters of the first and last words ("Mariam Al Hashimi" → "MH"). In Arabic names the
 *  article "ال" is skipped ("خالد المنصوري" → "خ" + "م") and a zero-width non-joiner keeps the two letters apart, so they
 *  read as initials rather than joining into a word. Latin letters are upper-cased. An empty name gives "?". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  const first = (word: string) => {
    const letters = Array.from(word)
    const skip = letters.length > 2 && letters[0] === 'ا' && letters[1] === 'ل' ? 2 : 0
    return letters[skip] ?? letters[0] ?? ''
  }
  if (words.length === 1) return first(words[0]).toLocaleUpperCase()
  const a = first(words[0])
  const b = first(words[words.length - 1])
  const joiner = ARABIC_LETTER.test(a) && ARABIC_LETTER.test(b) ? '‌' : ''
  return `${a}${joiner}${b}`.toLocaleUpperCase()
}
